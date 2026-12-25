import { editablePath, nearestSegment, nodesPath } from '../geometry/curves.js'
import { reducePoints, smoothNodes } from '../geometry/common.js'
import { transformDivider, id, refresh } from '../scene/model.js'
import { layerEditable } from '../scene/hierarchy.js'
import { escape as esc } from '../shared/escape.js'
import { dist, snapLine } from './coordinates.js'
import { endpoint, snapPoint, closestDivider } from '../geometry/divider-snap.js'
import { constructionLines, figureAt, figureIndices, removeDividers } from '../scene/figures.js'

// Guides share the document's coordinate system. Only the overlay draws
// their dash and handles; the fill solver reads the centre paths directly.
export function sketchGuide(s, px) {
  const paths = s.showDividers ? (s.doc.dividers ?? []) : []
  let html = ''
  const construction = constructionLines(s.doc)
  const divider = (d, selected = false, guide = false) =>
    guide && !selected
      ? `<path data-divider="" data-construction="" d="${esc(d)}" fill="none" stroke="#785abe" stroke-opacity=".62" stroke-width="${px * 1.45}" stroke-linecap="round"/>`
      : `<path data-divider="" ${selected ? 'data-selected="true"' : ''} d="${esc(d)}" fill="none" stroke="${selected ? '#3847e5' : '#089bd9'}" stroke-opacity=".9" stroke-width="${px * (selected ? 2.6 : 1.8)}" stroke-dasharray="${px * 6} ${px * 4}" stroke-linecap="round"/>`

  const selected = new Set(s.dividerSelection.map((item) => item.index))
  if (s.tracing) selected.add(s.traceIndex)
  for (const [j, d] of paths.entries())
    if (!s.erasedDividers?.has(j) && !(s.dividerDraft && s.dividerEdit?.index === j))
      html += divider(d, selected.has(j), construction?.has(j))
  if (s.dividerDraft) html += divider(s.dividerDraft)
  if (s.dividerEdit)
    for (const n of s.dividerEdit.contour.nodes)
      html += `<circle data-sketch-node="" cx="${n.x}" cy="${n.y}" r="${px * 5}" fill="white" stroke="#3356cc" stroke-width="${px * 1.6}"/>`

  return html
}
export function createSketch(s, { drawing, curve, overlay, commit, activeLayer, notify }) {
  function trace(indices) {
    if (!s.showDividers || !indices.length) {
      notify(
        s.showDividers ? '따라 그릴 밑그림 선을 눌러 주세요.' : '눈 버튼으로 밑그림 선을 표시하세요.',
      )
      return
    }
    const layer = activeLayer()
    if (!layer || !layerEditable(layer, s.pin)) {
      notify('그릴 레이어를 표시하고 잠금을 해제하세요.')
      return
    }
    const strokes = indices.map((index) => {
      const item = { ...s.pen, id: id(), penMode: 'edited', spine: s.doc.dividers[index], fill: s.color }
      refresh(item)
      return item
    })
    for (const item of strokes) layer.items.push(item)
    commit()
    notify(
      `${layer.name} 레이어에 ${strokes.length}획을 그렸어요. 눈 버튼으로 밑그림 선을 숨길 수 있어요.`,
    )
  }
  function hit(p, tolerance = 9) {
    if (!s.showDividers || !s.doc.dividers) return -1
    return closestDivider(s.doc.dividers, p, tolerance / s.view.s)
  }
  function clear() {
    s.traceIndex = -1
    s.dividerSnapPoint = s.dividerEdit = s.dividerDraft = s.erasedDividers = null
  }
  function down(base) {
    const drag = { ...base, rawStart: base.p, t: 'sketch', erase: s.eraseDivider }
    if (drag.erase) {
      s.erasedDividers = new Set()
      move(drag, base.p)
      return drag
    }
    const near = (p) => dist(base.p, p) * s.view.s < 10
    const node = s.dividerEdit?.contour.nodes.find(near)
    if (node) return { ...drag, node, original: { ...node } }
    clear()
    drag.p = snapPoint(s, base.p)
    if (s.dividerMode === 'bezier') return curve.down({ ...base, p: drag.p, rawStart: base.p })
    drag.points = [drag.p]

    overlay()
    return drag
  }
  function move(drag, p, shift) {
    if (!drag.erase) {
      if (drag.node) {
        const n = drag.original
        const { contour, index } = s.dividerEdit
        if (endpoint(contour, drag.node)) {
          const q = snapPoint(
            s,
            { x: n.x + p.x - drag.p.x, y: n.y + p.y - drag.p.y },
            index,
            contour.nodes[0] === drag.node ? 0 : -1,
          )
          p = { x: drag.p.x + q.x - n.x, y: drag.p.y + q.y - n.y }
        }
        const dx = p.x - drag.p.x,
          dy = p.y - drag.p.y
        Object.assign(drag.node, {
          x: n.x + dx,
          y: n.y + dy,
          inX: n.inX + dx,
          inY: n.inY + dy,
          outX: n.outX + dx,
          outY: n.outY + dy,
        })
        s.dividerDraft = nodesPath([s.dividerEdit.contour])
      } else if (s.dividerMode === 'line') {
        const end = snapPoint(s, shift ? snapLine(drag.p, p) : p)
        s.dividerDraft = nodesPath([{ nodes: [drag.p, end] }])
      } else {
        if (dist(p, drag.points.at(-1)) * s.view.s >= 1) drag.points.push(p)
        const end = snapPoint(s, p)
        const points =
          s.dividerSnapPoint && drag.points.length > 1 ? drag.points.with(-1, end) : drag.points
        const closed = points.length > 4 && dist(drag.p, end) * s.view.s < 8
        const simple = reducePoints(points, 1 / s.view.s)
        if (closed && simple.length > 3) simple.pop()
        s.dividerDraft = nodesPath([{ nodes: smoothNodes(simple, 0.8, closed), closed }])
      }
    } else {
      const start = drag.last ?? drag.p
      const steps = Math.max(1, Math.ceil((dist(start, p) * s.view.s) / 8))
      for (const [j, d] of (s.doc.dividers ?? []).entries()) {
        if (s.erasedDividers.has(j)) continue
        for (let k = 1; k <= steps; k++) {
          const q = {
            x: start.x + ((p.x - start.x) * k) / steps,
            y: start.y + ((p.y - start.y) * k) / steps,
          }
          if (nearestSegment({ d }, q, 9 / s.view.s)) {
            const figure = figureAt(s.doc, j)
            for (const index of figure ? figureIndices(figure) : [j]) s.erasedDividers.add(index)
            break
          }
        }
      }
      drag.last = p
    }
    overlay()
  }
  function up(drag, p, shift) {
    move(drag, p, shift)
    const paths = s.doc.dividers ?? []
    const tap = dist(drag.rawStart, p) * s.view.s < 3
    const end = s.dividerSnapPoint ?? p
    s.dividerSnapPoint = null
    if (!drag.erase) {
      if (drag.node) {
        if (tap) s.dividerEdit.contour = editablePath(paths[s.dividerEdit.index])[0]
        else s.doc.dividers = paths.with(s.dividerEdit.index, s.dividerDraft)
      } else if (
        (tap && (drag.points?.length ?? 0) < 5) ||
        (s.dividerMode === 'line' && dist(drag.p, end) * s.view.s < 0.5)
      ) {
        const index = hit(p)
        if (figureAt(s.doc, index)) notify('선택 도구로 인체 모형을 두 번 누르면 포즈를 바꿀 수 있어요.')
        else if (index >= 0) s.dividerEdit = { index, contour: editablePath(paths[index])[0] }
      } else {
        const copies = drawing.matrices().map((m) => transformDivider(s.dividerDraft, m))
        s.doc.dividers = [...paths, ...copies]
      }
      s.dividerDraft = null
    } else {
      if (s.erasedDividers.size) removeDividers(s.doc, s.erasedDividers)
      clear()
    }
    commit()
  }
  return { down, move, up, clear, hit, trace }
}
