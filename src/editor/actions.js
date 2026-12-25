import { templates } from '../artwork/index.js'
import { findSketch } from '../artwork/sketches.js'
import { project, resizeProject } from '../scene/index.js'
import {
  selectable,
  editSelection,
  copySelection,
  transferSelection,
  pasteSelection,
  selectDividers,
} from '../scene/selection.js'
import { placeDividers } from '../scene/model.js'
import { layerEditable } from '../scene/hierarchy.js'
import { openFigure } from '../ui/figure.js'
import { showLayerTransfer } from '../ui/dialogs.js'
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
  function insertGuides({ dividers, size, id }, ratio = 1) {
    const { doc, currentLayer: layer } = state
    if (!layerEditable(layer)) {
      modal.close()
      notify('밑그림을 추가하려면 현재 레이어를 표시하고 잠금을 해제하세요.')
      return
    }
    const start = layer.dividers?.length ?? 0
    const paths = placeDividers(dividers, doc, ratio, size)
    layer.dividers = [...(layer.dividers ?? []), ...paths]
    if (id) doc.sketchId = id
    modal.close()
    if (!state.showDividers) toggleSketch()
    tool('transform')
    selectDividers(
      state,
      paths.map((_, i) => start + i),
    )
    commit()
    panels()
    document.querySelector('#art').focus({ preventScroll: true })
    notify('추가한 점선을 끌어 옮기거나 모서리로 크기를 조절하세요.')
  }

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
        close()
        if (!layerEditable(state.currentLayer)) {
          notify('인체 모형을 추가하려면 현재 레이어를 표시하고 잠금을 해제하세요.')
          break
        }
        openFigure({ modal, dialog, onApply: insertGuides })
        break
      case 'insertSketch': {
        const sketch = findSketch(v)
        if (sketch) insertGuides(sketch, Number(modal.querySelector('#sketchSize').value))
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
        input.sketch.trace(state.dividerSelection.map((item) => item.d))
        break
      case 'alignEndpoints': {
        if (!state.dividerSelection.length) break
        const indices = state.dividerSelection.map((item) => item.index)
        const { paths, changed } = alignEndpoints(state.currentLayer.dividers, indices, 9 / state.view.s)
        if (changed) {
          state.currentLayer.dividers = paths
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
        if (
          !state.showDividers ||
          !state.currentLayer.dividers?.length ||
          !layerEditable(state.currentLayer)
        )
          break
        if (state.tool !== 'transform') tool('transform')
        selectDividers(
          state,
          state.currentLayer.dividers.map((_, i) => i),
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
          notify(state.dividerSelection.length ? '밑그림 선을 복사했어요.' : '선택한 도형을 복사했어요.')
        }
        break
      case 'transfer': {
        if (!v) return showLayerTransfer(dialog, state)
        const previous = state.pin
        const target = modal.querySelector('#transfer-layer').value
        if (!transferSelection(state, target, v === 'copy'))
          return notify('편집 가능한 레이어를 선택하세요.')
        modal.close()
        commit(previous)
        update()
        notify(`‘${state.currentLayer.name}’에 ${v === 'copy' ? '복사했어요.' : '옮겼어요.'}`)
        break
      }
      case 'paste':
        if (!state.clipboard) return notify('먼저 도형이나 밑그림을 복사하세요.')
        if (!pasteSelection(state, v === 'here'))
          return notify('보이고 잠금 해제된 레이어를 선택하세요.')
        if (state.dividerSelection.length && !state.showDividers) toggleSketch()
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
