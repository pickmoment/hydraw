import { templates } from '../artwork/index.js'
import { findSketch } from '../artwork/sketches.js'
import { project, resizeProject } from '../scene/index.js'
import { defaultSize } from '../shared/dimensions.js'
import { readSize } from '../ui/size.js'
import { hintOnce } from '../ui/dom.js'

export function createDrawingActions({
  state,
  session,
  modal,
  files,
  input,
  close,
  color,
  displayDoc,
  renameDrawing,
  toggleSketch,
  commit,
  update,
  notify,
  gallery,
  drawingList,
  drawingName,
  confirmDrawingDelete,
  saveRecovery,
  resize,
}) {
  const { drawings } = session
  let historyRequest = 0

  async function withHistory(ids, run) {
    const request = ++historyRequest
    modal.querySelector('.drawing-load-message')?.remove()
    if (ids?.every((id) => drawings.isLoaded(id))) return run()

    const view = modal.open ? modal.firstElementChild : null
    const row = ids && modal.querySelector('.drawing-list > li')
    const active = drawings.id()
    const message = view && document.createElement('p')
    if (message) {
      message.className = 'small drawing-load-message'
      message.setAttribute('role', 'status')
      message.textContent = '그림을 불러오는 중…'
      modal.append(message)
    }
    let loaded
    try {
      loaded = ids
        ? (await Promise.all(ids.map((id) => session.ensureDrawing(id)))).every(Boolean)
        : await session.ensureAll()
    } catch {
      loaded = false
    }
    if (request !== historyRequest || view !== (modal.open ? modal.firstElementChild : null)) return
    if (active !== drawings.id() || (row && !row.isConnected)) return message?.remove()
    if (!loaded) {
      const error = ids
        ? '그림을 불러오지 못했어요.'
        : '그림을 모두 불러오지 못해 목록 백업을 만들지 못했어요.'
      const detail = session.recovery || '잠시 후 다시 시도해 주세요.'
      const text = error + ' ' + detail
      if (message) message.textContent = text
      else notify(text)
      return
    }
    message?.remove()
    return run()
  }

  return async function drawingAction(a, v) {
    switch (a) {
      case 'gallery':
        close()
        gallery(v)
        break
      case 'drawingList':
        close()
        drawingList()
        break
      case 'drawingDuplicate': {
        const id = decodeURIComponent(v)
        return withHistory([id], () => {
          const doc = drawings.duplicate(id)
          if (doc) displayDoc(doc)
          drawingList()
        })
      }
      case 'libraryBackup':
        return withHistory(null, files.backup)
      case 'libraryRestore':
        files.load('backup')
        break
      case 'saveRecovery':
        close()
        saveRecovery()
        break
      case 'drawingOpen': {
        const id = decodeURIComponent(v)
        return withHistory([id], () => {
          const doc = drawings.open(id)
          modal.close()
          if (doc) displayDoc(doc)
        })
      }
      case 'rename':
      case 'drawingRename': {
        const id = v ? decodeURIComponent(v) : drawings.id()
        const doc = drawings.list().find((entry) => entry.id === id)
        if (!doc) return
        close()
        drawingName(
          doc.name,
          (name) =>
            withHistory([id], () => {
              renameDrawing(id, name)
              if (v) drawingList()
              else modal.close()
            }),
          !!v,
        )
        break
      }
      case 'drawingDelete': {
        const id = decodeURIComponent(v)
        return withHistory([id], () => {
          const doc = drawings.list().find((entry) => entry.id === id)
          if (doc) confirmDrawingDelete(id, doc.name)
        })
      }
      case 'drawingRemove': {
        const id = decodeURIComponent(v)
        const active = id === drawings.id()
        const fallback = active && drawings.list().find((entry) => entry.id !== id)
        return withHistory(fallback ? [id, fallback.id] : [id], () => {
          const doc = drawings.remove(id)
          if (active) displayDoc(doc ?? drawings.create(project()))
          else session.persist()
          drawingList()
        })
      }
      case 'resize':
        close()
        resize()
        break
      case 'applySize': {
        const size = readSize(modal)
        if (!size) return
        resizeProject(state.doc, size, modal.querySelector('#resizeMode').value)
        modal.close()
        state.selected = null
        state.mode = 'move'
        input.fit()
        commit()
        update()
        break
      }
      case 'sketch': {
        const size = readSize(modal)
        const sketch = findSketch(v)
        if (!size || !sketch) return
        const palette = modal.querySelector('#suggestedPalette').checked ? sketch.palette : undefined
        const doc = drawings.create(project({ ...sketch, palette }, size))
        modal.close()
        if (!state.showDividers) toggleSketch()
        Object.assign(state.fillStyle, {
          type: 'solid',
          startAlpha: 1,
          offset: 0,
          fade: 0,
          medium: 'plain',
          look: 'plain',
          overpaint: false,
        })
        displayDoc(doc, 'fill')
        color(doc.palette.at(-2))
        notify('색을 고르고 선 안쪽을 눌러 보세요. 눈 버튼으로 밑그림 선을 숨길 수 있어요.')
        break
      }
      case 'new': {
        const size = readSize(modal)
        if (!size) return
        modal.close()
        displayDoc(drawings.create(project(templates[Number(v) - 1], size)))
        if (v === '0') hintOnce('blank', '선을 그리려면 펜을 선택하세요.')
        break
      }
      case 'save':
        files.saveProject()
        if (['file', 'export'].includes(state.panel)) close()
        break
      case 'newSvg': {
        const size = v === 'gallery' ? readSize(modal) : defaultSize
        if (!size) return
        modal.close()
        files.load('svg', size)
        break
      }
      case 'load': {
        const workOnly = v === 'image' && document.querySelector('#photoWorkOnly')?.checked
        if (modal.open) modal.close()
        close()
        files.load(v, undefined, workOnly)
        break
      }
      case 'svg':
        close()
        try {
          await files.saveSVG()
        } catch {
          notify('SVG 파일을 만들지 못했어요.')
        }
        break
      case 'png':
        files.savePNG(+document.querySelector('#scale').value, document.querySelector('#alpha').checked)
        close()
        break
      case 'movie': {
        close()
        try {
          const { showMovie, waitForMoviePhotos } = await import('../movie/index.js')
          const history = drawings.history
          const record = history.records[history.index]
          await waitForMoviePhotos(history)
          if (history === drawings.history && history.records[history.index] === record)
            showMovie(history, modal)
        } catch {
          notify('과정 보기를 열지 못했어요.')
        }
        break
      }
    }
  }
}
