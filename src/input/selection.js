import { partAt } from '../scene/part-groups.js'
import { nearestSegment } from '../geometry/curves.js'
import { matrix } from '../scene/model.js'
import { insertNode, isNodeMode } from '../scene/node-edit.js'
import { selectedItems, selectBox, selectDividers } from '../scene/selection.js'
import { createLayerSelection } from './layer-selection.js'

// Each press returns its pending gesture. The input controller owns pointer capture,
// cancellation and the decision to turn a frame press into a drag or a tap.
export function createSelection(
  s,
  { art, paper, stage, guides, sketch, coords, selected, notify, rails, overlay, panels, commit },
) {
  const view = s.view
  const layerSelection = createLayerSelection(s, { art, paper, notify, rails, overlay, panels })
  function nearSegment(e, p = coords(e)) {
    if (!s.nodeEdit?.d) return null
    return nearestSegment(
      { d: s.nodeEdit.d, m: s.nodeEdit.item.m },
      p,
      (e.pointerType === 'touch' ? 18 : 9) / view.s,
    )
  }
  function addNode(e, explicit) {
    const edit = s.nodeEdit
    if (!edit || selectedItems(s)[0] !== edit.item) return
    const hit = nearSegment(e)
    if (!hit || hit.distance * view.s < (explicit ? 3 : 6)) {
      if (explicit)
        notify(hit ? '기존 노드에서 조금 떨어진 곳을 누르세요.' : '점과 점 사이의 선을 누르세요.')
      return
    }
    if (!insertNode(edit, hit)) return
    notify('')
    s.picking = false
    commit()
    panels()
  }
  function startMarquee(base, add, guidesOnly = false) {
    const previous = {
      ids: s.ids,
      dividerSelection: s.dividerSelection,
      mode: s.mode,
      nodeEdit: s.nodeEdit,
    }
    if (!add || (guidesOnly && s.ids.size)) s.selected = null
    s.mode = 'move'
    const marquee = {
      ...base,
      t: 'marquee',
      previous,
      baseIds: s.ids,
      baseDividers: s.dividerSelection,
      guidesOnly,
      canOffer: !add && !guidesOnly,
    }
    overlay()
    panels()
    return marquee
  }
  function finishMarquee(drag, e) {
    selectBox(s, drag.p, coords(e), drag.baseIds, drag.baseDividers, drag.guidesOnly, drag.polygon)
    s.marquee = null
    overlay()
    panels()
    if (drag.canOffer && !s.ids.size && !s.dividerSelection.length) layerSelection.offer(drag.p)
  }
  function startTransform(base, handle) {
    if (s.mode === 'warp' && !handle) return
    const items = selectedItems(s)
    const i = items[0]
    if (!i) return
    if (!handle) stage.classList.add('moving-selection')
    return {
      ...base,
      before: s.doc,
      t: handle?.t || 'move',
      i,
      handle,
      originals: items.map((item) => [item, matrix(item)]),
      dividerPaths: s.dividerSelection.length ? s.currentLayer.dividers : null,
    }
  }
  function selectAt(e, base, handle, tap = false) {
    const { p } = base
    const inFrame = !tap && !handle && !e.shiftKey && guides.insideFrame(p)
    // Defer picking until release so dragging across gaps or background paint
    // can move a selection without first changing its members.
    if (inFrame && (s.dividerSelection.length || s.ids.size > 1)) {
      return { t: 'frame', event: e, base }
    }
    if (isNodeMode(s.mode) && handle?.n) {
      const chosen = s.nodeEdit.selected
      const toggle = (e.shiftKey || s.nodeEdit.multi) && handle.t === 'node'
      if (toggle && chosen.has(handle.n)) chosen.delete(handle.n)
      else {
        if (!toggle && !chosen.has(handle.n)) chosen.clear()
        chosen.add(handle.n)
      }
      overlay()
      panels()
      if (toggle) return
    }
    // Shift still selects painted artwork underneath a guide.
    const underneath = !handle && e.shiftKey ? layerSelection.painted(p, false) : null
    const dividerIndex =
      !handle && !underneath && !(e.shiftKey && s.ids.size)
        ? sketch.hit(p, e.pointerType === 'touch' ? 15 : 7)
        : -1
    if (dividerIndex >= 0) {
      const part = partAt(s.currentLayer, dividerIndex)
      if (e.shiftKey) {
        const indices = new Set(s.dividerSelection.map((item) => item.index))
        const toggle = part?.indices ?? [dividerIndex]
        const remove = toggle.every((i) => indices.has(i))
        for (const i of toggle)
          if (remove) indices.delete(i)
          else indices.add(i)
        selectDividers(s, [...indices])
        overlay()
        panels()
        return
      }
      if (part && (tap || !s.dividerSelection.some((item) => item.index === dividerIndex)))
        selectDividers(s, part.indices)
      else if (!s.dividerSelection.some((item) => item.index === dividerIndex))
        selectDividers(s, [dividerIndex], 'nodes')
      else s.nodeEdit?.selected.clear()
      overlay()
      panels()
    } else if (!handle) {
      const found = e.shiftKey ? underneath : layerSelection.painted(p, s.selectAllLayers)
      if (
        !e.shiftKey &&
        isNodeMode(s.mode) &&
        s.nodeEdit &&
        (found?.i === selected() || nearSegment(e, p))
      ) {
        s.nodeEdit.selected.clear()
        overlay()
        panels()
        return
      }
      if (!found || found.l.locked) {
        // With one painted item, honor any other object visible through a hole first.
        if (inFrame) {
          return { t: 'frame', event: e, base }
        }
        if (!tap) return startMarquee(base, e.shiftKey)
        s.selected = null
        overlay()
        panels()
        layerSelection.offer(p)
        return
      }
      if (e.shiftKey || !s.ids.has(found.i.id)) {
        if (!layerSelection.select(found, e.shiftKey)) {
          notify('현재 레이어에서 편집할 수 있는 도형을 선택하세요.')
          return
        }
      }
      overlay()
      panels()
      if (e.shiftKey) return
    }
    if (!tap) return startTransform(base, handle)
  }

  return { selectAt, startMarquee, finishMarquee, startTransform, addNode }
}
