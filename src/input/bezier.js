import { nodesPath } from '../geometry/curves.js'
import { penOutline } from '../geometry/pen.js'
import { id, values, transformDivider } from '../scene/model.js'
import { layerEditable } from '../scene/hierarchy.js'
import { grainPattern, inkTexture } from '../scene/pencil.js'
import { dist } from './coordinates.js'
import { guideTargets, nodeOverlay } from './smart-guides.js'
import { escape as esc } from '../shared/escape.js'

// The draft is not part of the document or its history. All copies share
// one local path and enter the destination layer together on completion.
export function createBezier(s, { activeLayer, matrices, overlay, panels, notify, commit }) {
  function finish(closed = false, refreshPanel = true) {
    const c = s.curve
    if (!c) return
    s.dividerSnapPoint = null
    s.curve = null
    const layer = s.doc.layers.find((l) => l.id === c.layer)
    if (c.divider && c.nodes.length >= 2 && layer && layerEditable(layer, s.pin)) {
      const spine = nodesPath([{ nodes: c.nodes, closed }])
      layer.dividers = [
        ...(layer.dividers ?? []),
        ...c.copies.map((m) => transformDivider(spine, new DOMMatrix(m))),
      ]
      commit()
    } else if (!c.divider && c.nodes.length >= 2 && layer && layerEditable(layer, s.pin)) {
      const spine = nodesPath([{ nodes: c.nodes, closed }])
      const d = penOutline({ ...s.pen, spine })
      for (const [j, m] of c.copies.entries()) {
        const item = { ...s.pen, penMode: 'bezier', spine, d, fill: s.color, id: id() }
        if (j) item.m = m
        else s.selected = item.id
        layer.items.push(item)
      }
      commit()
    }
    overlay()
    if (refreshPanel) panels()
  }
  function cancel() {
    s.dividerSnapPoint = null
    s.curve = null
    overlay()
    panels()
  }
  function undo() {
    s.curve.nodes.pop()
    s.dividerSnapPoint = null
    s.curve.hover = s.curve.targets = s.curve.snapPaths = null
    if (!s.curve.nodes.length) return cancel()
    overlay()
  }
  function down(base) {
    const { p } = base
    if (!s.curve) {
      const l = activeLayer()
      const divider = s.sketching
      if (!layerEditable(l)) {
        notify('레이어를 표시하고 잠금을 해제하세요.')
        return
      }
      s.selected = null
      s.curve = { layer: l.id, divider, copies: matrices().map(values), nodes: [] }
      panels()
    }
    const c = s.curve
    c.hover = null
    if (c.nodes.length >= 3 && dist(c.nodes[0], p) * s.view.s < 10) return finish(true)
    if (c.nodes.length && dist(c.nodes.at(-1), p) * s.view.s < 5) {
      if (c.nodes.length >= 2) finish()
      return
    }
    c.nodes.push({ ...p, inX: p.x, inY: p.y, outX: p.x, outY: p.y })
    c.targets = c.snapPaths = null
    overlay()
    return { ...base, t: 'bezier' }
  }
  function handle(p, rawStart) {
    s.curve.snapPaths = null
    const n = s.curve.nodes.at(-1)
    if (rawStart) p = { x: n.x + p.x - rawStart.x, y: n.y + p.y - rawStart.y }
    if (dist(n, p) * s.view.s < 3) p = n
    n.outX = p.x
    n.outY = p.y
    n.inX = 2 * n.x - p.x
    n.inY = 2 * n.y - p.y
    overlay()
  }
  return { finish, cancel, undo, down, handle }
}

export function curveGuide(s, px) {
  const { nodes, copies, hover } = s.curve
  const spine = nodesPath([{ nodes }])
  const d = s.curve.divider ? '' : penOutline({ ...s.pen, spine })
  const grain = s.pen.penStyle.grain
  const color = esc(s.color)
  const defs = grain
    ? `<defs>${grainPattern('curve-grain', color, grain, inkTexture(s.pen))}</defs>`
    : ''
  const fill = grain ? 'url(#curve-grain)' : color
  let html = s.curve.divider
    ? ''
    : defs +
      copies
        .map(
          (m) => `<path d="${d}" fill="${fill}" opacity="${s.pen.opacity}" transform="matrix(${m})"/>`,
        )
        .join('')
  const n = nodes.at(-1)
  const dot = (x, y, r, paint = 'white') =>
    `<circle cx="${x}" cy="${y}" r="${px * r}" stroke="#5056e8" fill="${paint}" stroke-width="${px * 1.5}"/>`
  const line = (path, dash = 0) =>
    `<path d="${path}" stroke="#5362ee" stroke-width="${px * 1.4}" stroke-dasharray="${px * dash}" fill="none"/>`
  html += s.curve.divider
    ? copies.map((m) => `<g transform="matrix(${m})">${line(spine, 4)}</g>`).join('')
    : line(spine)
  if (hover) {
    if (s.curve.divider && s.smartGuides !== false && dist(n, hover) > 2 * px) {
      s.curve.targets ??= guideTargets(s.doc, [], { dividers: 'nodes', points: nodes })
      html += nodeOverlay([hover], s.curve.targets, px, 18)
    }
    html += line(nodesPath([{ nodes: [n, hover] }]), 5)
  }
  if (n.outX !== n.x || n.outY !== n.y) {
    html +=
      line(`M${n.inX} ${n.inY}L${n.outX} ${n.outY}`) + dot(n.inX, n.inY, 3) + dot(n.outX, n.outY, 3)
  }
  for (const p of nodes) html += dot(p.x, p.y, p === nodes[0] ? 5 : 4, p === n ? '#5362ee' : 'white')
  return html
}
