import {
  selectable,
  editSelection,
  copySelection,
  transferSelection,
  pasteSelection,
  selectDividers,
} from '../scene/selection.js'
import { copyParts } from '../scene/part-groups.js'
import { layerEditable } from '../scene/hierarchy.js'
import { captureSketchElement } from '../scene/sketch-elements.js'
import { showLayerTransfer } from '../ui/dialogs.js'
import { showSaveSketchElement } from '../ui/sketches.js'
import { alignEndpoints } from '../geometry/divider-snap.js'
import { createDrawingActions } from './drawing-actions.js'
import { createGuideActions } from './guide-actions.js'
import { chooseMedium } from '../watercolor/panel.js'

export function createActions(context) {
  const {
    palettes,
    state,
    modal,
    dialog,
    input,
    open,
    close,
    panels,
    tool,
    color,
    step,
    canvasView,
    focusMode,
    toggleSketch,
    commit,
    update,
    notify,
    help,
    shortcuts,
  } = context
  const { openModel, copyPenGuides } = createGuideActions(context)
  const drawingAction = createDrawingActions({ ...context, openSolid: () => openModel('addSolid') })

  let switching = false
  async function switchMode(mode) {
    if (switching || input.isDragging() || modal.open || state.comicDraft) return
    switching = true
    try {
      close()
      if (state.animation) {
        if (mode === 'animation' || !(await state.animation.send('close'))) return
      }
      if (mode === 'comic') {
        if (context.comic) return context.comic.resume()
        const { openComic } = await import('../comic/index.js')
        await openComic(context, switchMode)
      } else if (mode === 'animation') {
        const { openAnimation } = await import('../animation/editor.js')
        if (!input.isDragging() && !modal.open) openAnimation(context)
      }
    } catch (error) {
      console.error(error)
      notify('작업 화면을 열지 못했어요.')
    } finally {
      switching = false
    }
  }

  return async function action(key) {
    const [a, v] = key.split(':')
    if (a === 'toggleSketch') return toggleSketch()
    if (a === 'stampRuler' && !input.isDragging()) return input.sketch.stampRuler()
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
    if (['drawing', 'comic', 'animation'].includes(key)) return switchMode(key)
    if (state.animation) {
      if (a === 'animation') return state.animation.send(v)
      if (a === 'save' || a === 'rename') return state.animation.send(a)
      if (a === 'movie') return state.animation.send('play')
      if (key === 'panel:export') return state.animation.send('export')
      if (
        [
          'gallery',
          'new',
          'newSvg',
          'comic',
          'drawingList',
          'libraryBackup',
          'libraryRestore',
          'saveRecovery',
          'resize',
          'applySize',
        ].includes(a) ||
        a.startsWith('drawing') ||
        (a === 'load' && !v)
      )
        return notify('애니메이션에서 나간 뒤 다른 그림을 열어 주세요.')
    }
    if (state.comicDraft) {
      if (a === 'comicApply' || a === 'comicCancel') return state.comicDraft.finish(a === 'comicApply')
      if (
        [
          'comic',
          'animation',
          'gallery',
          'drawingList',
          'new',
          'newSvg',
          'rename',
          'libraryRestore',
          'libraryBackup',
          'saveRecovery',
        ].includes(a) ||
        (a === 'load' && !v)
      ) {
        return notify('만화에 적용하거나 취소한 다음 다른 그림을 열어 주세요.')
      }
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
      case 'finishWarp':
        state.mode = 'move'
        input.overlay()
        panels()
        break
      case 'selectionOrder': {
        open('tool')
        const order = document.querySelector('#panel .order-controls')
        order?.scrollIntoView({ block: 'center' })
        order?.querySelector('button:enabled')?.focus({ preventScroll: true })
        break
      }
      case 'studio': {
        chooseMedium(state.wash, v)
        tool('wash')
        if (!document.querySelector('#inspector').offsetWidth) open('tool')
        const title = document.querySelector('.studio-current')
        title?.scrollIntoView({ block: 'nearest' })
        title?.focus({ preventScroll: true })
        break
      }
      case 'paintMode':
        if (state.tool !== v) {
          tool(v, false, state.panel === 'tool')
          document.querySelector(`[data-action="paintMode:${v}"]`)?.focus({ preventScroll: true })
        }
        break
      case 'tool':
        tool(v === 'fill' && state.tool === 'touch' ? 'touch' : v, true)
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
      case 'artLooks':
        close()
        context.editLooks()
        break
      case 'addFigure':
      case 'addSolid':
        return openModel(a)
      case 'parts':
        context.parts.open()
        break
      case 'partEdit':
        context.parts.edit(v)
        break
      case 'saveSketchElement': {
        if (!layerEditable(state.currentLayer) || !state.dividerSelection.length) break
        const sketch = captureSketchElement(state.dividerSelection.map(({ d }) => d))
        if (sketch) {
          const groups = copyParts(
            state.currentLayer,
            state.dividerSelection.map((item) => item.index),
          )
          if (groups.length && groups.flatMap((g) => g.indices).length === sketch.dividers.length)
            sketch.groups = groups
          showSaveSketchElement(context, sketch)
        } else notify('저장할 수 있는 밑그림 선이 없어요.')
        break
      }
      case 'penToDividers':
        return copyPenGuides()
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
      default:
        return drawingAction(a, v)
    }
  }
}
