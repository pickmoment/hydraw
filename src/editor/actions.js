import { templates } from '../artwork/index.js'
import { project, resizeProject } from '../scene/index.js'
import { selectable, editSelection, copySelection, pasteSelection } from '../scene/selection.js'
import { readSize } from '../ui/size.js'
import { pendingImages } from '../scene/raster.js'

export function createActions({
  palettes,
  state,
  session,
  modal,
  files,
  input,
  open,
  close,
  panels,
  tool,
  color,
  step,
  displayDoc,
  renameDrawing,
  canvasView,
  focusMode,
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
  help,
  shortcuts,
}) {
  const { drawings } = session
  return async function action(key) {
    const [a, v] = key.split(':')
    if (a === 'toggleSketch') return toggleSketch()
    if (state.curve) {
      if (a === 'curveCancel') return input.curve.cancel()
      if (a === 'curveFinish') return input.curve.finish()
      if (a === 'undo' || a === 'curveUndo') return input.curve.undo()
      if (
        ![
          'hand',
          'color',
          'pick',
          'editColor',
          'palettes',
          'dismiss',
          'fit',
          'plus',
          'minus',
          'cancelPick',
          'canvasView',
          'focusMode',
          'properties',
        ].includes(a) &&
        !['panel:color', 'tool:pen'].includes(key)
      )
        input.curve.finish()
    }
    if (
      input.text.active &&
      ![
        'color',
        'pick',
        'fit',
        'plus',
        'minus',
        'canvasView',
        'focusMode',
        'properties',
        'editColor',
        'palettes',
        'dismiss',
      ].includes(a) &&
      !['panel:color', 'tool:text'].includes(key)
    ) {
      if (!(await input.text.finish())) return
    }
    switch (a) {
      case 'focusMode':
        focusMode()
        break
      case 'layerList':
        open('layers')
        break
      case 'properties':
        if (state.panel === 'tool') close()
        else open(state.tool === 'text' ? 'tool' : '')
        break
      case 'editColor':
        open(state.panel === 'color' ? '' : 'color')
        break
      case 'palettes':
        palettes()
        break
      case 'hand':
        state.hand = !state.hand
        state.picking = false
        close()
        input.overlay()
        break
      case 'panel':
        open(state.panel === v ? '' : v)
        break
      case 'tool':
        tool(v, true)
        break
      case 'color':
        color(v)
        if (state.panel === 'color') panels()
        break
      case 'cancelPick':
        state.picking = false
        notify('')
        input.overlay()
        panels()
        break
      case 'fit':
        state.picking = false
        input.fit()
        panels()
        break
      case 'canvasView':
        canvasView()
        break
      case 'fitSelection':
        input.fitSelection()
        break
      case 'plus':
      case 'minus':
        input.zoom(a === 'plus' ? 1.2 : 1 / 1.2)
        break
      case 'undo':
      case 'redo':
        step(a === 'undo' ? -1 : 1)
        break
      case 'dismiss':
        modal.close()
        break
      case 'gallery':
        close()
        gallery()
        break
      case 'drawingList':
        close()
        drawingList()
        break
      case 'drawingDuplicate': {
        const doc = drawings.duplicate(decodeURIComponent(v))
        if (doc) displayDoc(doc)
        drawingList()
        break
      }
      case 'libraryBackup':
        files.backup()
        break
      case 'libraryRestore':
        files.load('backup')
        break
      case 'saveRecovery':
        close()
        saveRecovery(session)
        break
      case 'drawingOpen': {
        const doc = drawings.open(decodeURIComponent(v))
        modal.close()
        if (doc) displayDoc(doc)
        break
      }
      case 'rename':
      case 'drawingRename': {
        const id = v ? decodeURIComponent(v) : drawings.id()
        const doc = drawings.get(id)
        if (!doc) return
        close()
        drawingName(
          doc.name,
          (name) => {
            renameDrawing(id, name)
            if (v) drawingList()
            else modal.close()
          },
          !!v,
        )
        break
      }
      case 'drawingDelete': {
        const id = decodeURIComponent(v)
        const doc = drawings.get(id)
        if (doc) confirmDrawingDelete(id, doc.name)
        break
      }
      case 'drawingRemove': {
        const id = decodeURIComponent(v)
        const active = id === drawings.id()
        const doc = drawings.remove(id)
        if (active) displayDoc(doc ?? drawings.create(project()))
        else session.persist()
        drawingList()
        break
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
      case 'new':
      case 'mission': {
        const size = a === 'new' ? readSize(modal) : undefined
        if (a === 'new' && !size) return
        modal.close()
        const doc = drawings.create(project(a === 'new' ? templates[Number(v) - 1] : null, size))
        if (a === 'mission') {
          state.shape = 'circle'
          state.primitive = ''
          state.sub = false
        }
        displayDoc(doc, a === 'mission' ? 'blob' : undefined)
        if (a === 'mission') notify('같은 색으로 원 두 개를 겹쳐 그려 보세요.')
        break
      }

      case 'save':
        files.saveProject()
        if (['file', 'export'].includes(state.panel)) close()
        break
      case 'load':
        if (v === 'gallery') modal.close()
        close()
        files.load(v)
        break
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
          const { showMovie } = await import('../movie/index.js')
          const history = drawings.history
          await Promise.all(pendingImages(history.items.values()))
          if (history === drawings.history) showMovie(history, modal)
        } catch {
          notify('타임랩스를 열지 못했어요.')
        }
        break
      }
      case 'help':
        close()
        help()
        break
      case 'keys':
        shortcuts()
        break
      case 'selectAll':
        if (state.tool !== 'transform') tool('transform')
        state.selected = null
        state.ids = new Set(selectable(state).map((i) => i.id))
        state.mode = 'move'
        input.overlay()
        panels()
        break
      case 'copy':
        if (copySelection(state)) {
          panels()
          notify('선택한 도형을 복사했어요.')
        }
        break
      case 'paste':
        if (!state.clipboard) return notify('먼저 복사할 도형을 선택하세요.')
        if (!pasteSelection(state)) return notify('보이고 잠금 해제된 레이어를 선택하세요.')
        if (state.tool !== 'transform') tool('transform')
        commit()
        panels()
        break
      case 'align':
      case 'distribute':
      case 'group':
      case 'ungroup':
      case 'nudge':
      case 'scaleNodes':
      case 'order':
      case 'duplicate':
      case 'removeDivider':
      case 'delete':
        if (editSelection(state, a, v)) {
          const refocus =
            (a === 'scaleNodes' || a === 'order') && document.activeElement.dataset.action === key
          commit()
          panels()
          if (refocus) document.querySelector(`[data-action="${key}"]`)?.focus({ preventScroll: true })
        }
        break
      case 'pick':
        state.hand = false
        close()
        state.picking = 'color'
        input.overlay()
        notify('캔버스에서 색을 골라 주세요.')
        break
    }
  }
}
