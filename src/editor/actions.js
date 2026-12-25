import { templates } from '../artwork/index.js'
import { findSketch } from '../artwork/sketches.js'
import { project, resizeProject } from '../scene/index.js'
import {
  selectable,
  editSelection,
  copySelection,
  pasteSelection,
  selectDividers,
} from '../scene/selection.js'
import { placeDividers, placeFigure } from '../scene/model.js'
import { selectedFigure, figureAt } from '../scene/figures.js'
import { openFigure } from '../ui/figure.js'
import { readSize } from '../ui/size.js'
import { hintOnce } from '../ui/dom.js'
import { defaultSize } from '../shared/dimensions.js'
import { pendingImages } from '../scene/raster.js'
import { alignEndpoints } from '../geometry/divider-snap.js'

export function createActions({
  palettes,
  state,
  session,
  modal,
  dialog,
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
        !['panel:color', 'tool:' + state.tool].includes(key)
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
        gallery(v)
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
      case 'addFigure':
      case 'editFigure': {
        const { doc } = state
        const previous = a === 'editFigure' ? selectedFigure(state) : null
        if (a === 'editFigure' && !previous) return
        close()
        openFigure({
          modal,
          dialog,
          initial: previous,
          onApply: ({ rig, mode, paths }) => {
            const indices = placeFigure(doc, previous, { rig, mode }, paths)
            selectDividers(state, indices)
            if (!state.showDividers) toggleSketch()
            tool('transform')
            commit()
            panels()
            notify('밑그림 선을 끌어 옮기거나 두 번 눌러 포즈를 바꾸세요.')
          },
        })
        break
      }
      case 'detachFigure': {
        const figure = selectedFigure(state)
        if (!figure) return
        state.doc.figures = state.doc.figures.filter((f) => f !== figure)
        if (!state.doc.figures.length) delete state.doc.figures
        commit()
        panels()
        notify('개별 밑그림 선으로 분리했어요. 실행 취소하면 모형이 복원됩니다.')
        break
      }
      case 'insertSketch': {
        const sketch = findSketch(v)
        if (!sketch) return
        modal.close()
        const { doc } = state
        const start = doc.dividers?.length ?? 0
        const dividers = placeDividers(
          sketch.dividers,
          doc,
          Number(modal.querySelector('#sketchSize').value),
        )
        doc.dividers = [...(doc.dividers ?? []), ...dividers]
        doc.sketchId = sketch.id
        if (!state.showDividers) toggleSketch()
        tool('transform')
        selectDividers(
          state,
          dividers.map((_, i) => start + i),
        )
        commit()
        panels()
        notify('추가한 점선을 끌어 옮기거나 모서리로 크기를 조절하세요.')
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
        if (v === '0') hintOnce('blank', '선을 그리려면 스마트 펜을 선택하세요.')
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
      case 'load':
        if (modal.open) modal.close()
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
          notify('과정 보기를 열지 못했어요.')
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
      case 'traceDividers':
        input.sketch.trace(state.dividerSelection.map((item) => item.index))
        break
      case 'alignEndpoints': {
        if (!state.dividerSelection.length) break
        const indices = state.dividerSelection
          .map((item) => item.index)
          .filter((i) => !figureAt(state.doc, i))
        const { paths, changed } = alignEndpoints(state.doc.dividers, indices, 9 / state.view.s)
        if (changed) {
          state.doc.dividers = paths
          commit()
          panels()
        }
        notify(changed ? `끝점 ${changed}개를 맞췄어요.` : '가까운 선에 맞출 끝점이 없어요.')
        break
      }
      case 'dividerBox':
        tool('transform')
        state.picking = 'dividers'
        input.overlay()
        notify('선택할 밑그림 선을 드래그로 감싸세요.')
        break
      case 'selectDividers':
        if (!state.showDividers || !state.doc.dividers?.length) break
        if (state.tool !== 'transform') tool('transform')
        selectDividers(
          state,
          state.doc.dividers.map((_, i) => i),
        )
        input.overlay()
        panels()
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
