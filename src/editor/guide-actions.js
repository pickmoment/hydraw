import { layerEditable } from '../scene/hierarchy.js'
import { placeDividers } from '../scene/model.js'
import { selectDividers, selectedItems } from '../scene/selection.js'
import { penDividers } from '../scene/sketch-elements.js'

export function createGuideActions({
  state,
  modal,
  dialog,
  parts,
  close,
  tool,
  toggleSketch,
  commit,
  panels,
  notify,
}) {
  function addGuides(paths) {
    const layer = state.currentLayer
    const start = layer.dividers?.length ?? 0
    layer.dividers = [...(layer.dividers ?? []), ...paths]
    if (!state.showDividers) toggleSketch()
    if (state.tool !== 'wash') {
      tool('transform')
      selectDividers(
        state,
        paths.map((_, i) => start + i),
      )
    }
    commit()
    panels()
    document.querySelector('#art').focus({ preventScroll: true })
  }

  function copyPenGuides() {
    if (!layerEditable(state.currentLayer)) return
    const paths = penDividers(selectedItems(state))
    if (!paths.length) return notify('복사할 수 있는 펜 중심선이 없어요.')
    addGuides(paths)
    notify(`펜 중심선 ${paths.length}개를 밑그림으로 복사했어요.`)
  }

  function insertGuides({ dividers, size, perspective }) {
    modal.close()
    if (!layerEditable(state.currentLayer))
      return notify('밑그림을 추가하려면 현재 레이어를 표시하고 잠금을 해제하세요.')
    const paths = placeDividers(dividers, state.doc, 1, size)
    if (perspective) state.perspective = perspective
    addGuides(paths)
    notify(
      state.tool === 'wash'
        ? '밑그림을 추가했어요. 선 따라 또는 영역 안으로 칠해 보세요.'
        : '추가한 점선을 끌어 옮기거나 모서리로 크기를 조절하세요.',
    )
  }

  async function openModel(action) {
    close()
    if (parts.isOpen()) parts.close()
    const solid = action === 'addSolid'
    const title = solid ? '입체 모형' : '인체 모형'
    const { doc, currentLayer } = state
    if (!layerEditable(currentLayer))
      return notify(title + '을 추가하려면 현재 레이어를 표시하고 잠금을 해제하세요.')

    // Closing or replacing the loading dialog cancels this request.
    dialog(title, '<p role="status">편집기를 불러오는 중…</p>')
    const loading = modal.lastElementChild
    const pending = () => modal.open && modal.lastElementChild === loading
    let show
    try {
      show = solid
        ? (await import('../ui/solid.js')).openSolid
        : (await import('../ui/figure.js')).openFigure
    } catch {
      if (pending()) loading.textContent = '편집기를 불러오지 못했어요. 페이지를 새로고침해 주세요.'
      return
    }
    if (!pending()) return
    if (state.doc !== doc || state.currentLayer !== currentLayer || !layerEditable(currentLayer))
      return modal.close()
    show({ modal, dialog, doc, onApply: insertGuides, smartGuides: state.smartGuides })
  }

  return { openModel, copyPenGuides }
}
