import { editablePath, nodesPath } from '../geometry/curves.js'
import { dividerEraser } from '../geometry/dividers.js'
import { reducePoints, smoothNodes } from '../geometry/common.js'
import { transformDivider, id, refresh } from '../scene/model.js'
import { layerEditable, layerVisible } from '../scene/hierarchy.js'
import { escape as esc } from '../shared/escape.js'
import { dist, snapLine } from './coordinates.js'
import { endpoint, snapPoint, nearestDivider } from '../geometry/divider-snap.js'

export const dividerRadius = 9

// Guides share the document's coordinate system. Only the overlay draws
// their dash and handles; the fill solver reads the centre paths directly.
export function sketchGuide(s, px) {
  let html = ''
  const divider = (d, selected = false) =>
    `<path data-divider="" ${selected ? 'data-selected="true"' : ''} d="${esc(d)}" fill="none" stroke="${selected ? '#3847e5' : '#089bd9'}" stroke-opacity=".9" stroke-width="${px * (selected ? 2.6 : 1.8)}" stroke-dasharray="${px * 6} ${px * 4}" stroke-linecap="round"/>`

  const selected = new Set(s.dividerSelection.map((item) => item.index))
  for (const layer of s.doc.layers) {
    if (!s.showDividers || !layerVisible(layer) || !layer.dividers?.length) continue
    const current = layer === s.currentLayer
    html += `<g opacity="${layer.opacity}">`
    for (const [j, d] of layer.dividers.entries()) {
      if (current && s.dividerDraft && s.dividerEdit?.index === j) continue
      const pieces = current && s.dividerCuts?.get(j)
      if (pieces) for (const piece of pieces) html += divider(piece)
      else
        html += divider(
          d,
          (current && selected.has(j)) || (s.traceHit?.layer === layer && s.traceHit.index === j),
        )
    }
    html += '</g>'
  }
  if (s.dividerTip)
    html += `<circle cx="${s.dividerTip.x}" cy="${s.dividerTip.y}" r="${dividerRadius * px}" stroke="#3847e5" stroke-width="${px}" fill="#3847e51a"/>`
  if (s.dividerDraft) html += divider(s.dividerDraft)
  if (s.dividerEdit)
    for (const n of s.dividerEdit.contour.nodes)
      html += `<circle data-sketch-node="" cx="${n.x}" cy="${n.y}" r="${px * 5}" fill="white" stroke="#3356cc" stroke-width="${px * 1.6}"/>`

  return html
}
export function createSketch(
  s,
  { drawing, curve, overlay, commit, activeLayer, notify, ensureSketchVisible },
) {
  function trace(paths) {
    if (!s.showDividers || !paths.length) {
      notify(
        s.showDividers
          ? '참조 범위 안에서 따라 그릴 밑그림 선을 눌러 주세요.'
          : '눈 버튼으로 밑그림 선을 표시하세요.',
      )
      return
    }
    const layer = activeLayer()
    if (!layer || !layerEditable(layer, s.pin)) {
      notify('그릴 레이어를 표시하고 잠금을 해제하세요.')
      return
    }
    const strokes = paths.map((spine) => {
      const item = { ...s.pen, id: id(), penMode: 'edited', spine, fill: s.color }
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
    const layer = s.currentLayer
    if (!s.showDividers || !layerEditable(layer) || !layer.dividers) return -1
    return nearestDivider(layer.dividers, p, tolerance / s.view.s)?.index ?? -1
  }
  function traceAt(p, tolerance = 9) {
    let found = null
    let radius = tolerance / s.view.s
    for (const layer of s.traceLayers) {
      const match = nearestDivider(layer.dividers, p, radius)
      if (match) {
        radius = match.distance
        found = { layer, index: match.index }
      }
    }
    return found
  }
  function clear() {
    s.traceHit = null
    s.dividerSnapPoint = s.dividerEdit = s.dividerDraft = s.dividerCuts = s.dividerTip = null
  }
  function down(base) {
    if (!layerEditable(s.currentLayer)) {
      notify('현재 레이어를 표시하고 잠금을 해제하세요.')
      return
    }
    ensureSketchVisible()
    const drag = { ...base, rawStart: base.p, t: 'sketch', erase: s.eraseDivider }
    if (drag.erase) {
      s.dividerTip = base.p
      overlay()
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
      if (dist(start, p) * s.view.s < (drag.last ? 0.1 : 3)) return
      drag.cut ??= dividerEraser(s.currentLayer.dividers ?? [], dividerRadius / s.view.s)
      s.dividerCuts = drag.cut(start, p)
      s.dividerTip = p
      drag.last = p
    }
    overlay()
  }
  function up(drag, p, shift) {
    move(drag, p, shift)
    const layer = s.currentLayer
    const paths = layer.dividers ?? []
    const tap = dist(drag.rawStart, p) * s.view.s < 3
    const end = s.dividerSnapPoint ?? p
    s.dividerSnapPoint = null
    if (!drag.erase) {
      if (drag.node) {
        if (tap) s.dividerEdit.contour = editablePath(paths[s.dividerEdit.index])[0]
        else layer.dividers = paths.with(s.dividerEdit.index, s.dividerDraft)
      } else if (
        (tap && (drag.points?.length ?? 0) < 5) ||
        (s.dividerMode === 'line' && dist(drag.p, end) * s.view.s < 0.5)
      ) {
        const index = hit(p)
        if (index >= 0) s.dividerEdit = { index, contour: editablePath(paths[index])[0] }
      } else {
        const copies = drawing.matrices().map((m) => transformDivider(s.dividerDraft, m))
        layer.dividers = [...paths, ...copies]
      }
      s.dividerDraft = null
    } else {
      if (s.dividerCuts) {
        if (s.dividerCuts.size) layer.dividers = paths.flatMap((d, i) => s.dividerCuts.get(i) ?? d)
      } else {
        const index = hit(drag.p)
        if (index >= 0) layer.dividers = paths.toSpliced(index, 1)
      }
      clear()
    }
    commit()
  }
  return { down, move, up, clear, hit, trace, traceAt }
}
