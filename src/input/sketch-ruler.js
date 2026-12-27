import paper from 'paper'
import { clamp, dist } from './coordinates.js'
import { guideAssist } from '../geometry/divider-section.js'
import { nearestDivider, targets } from '../geometry/divider-snap.js'
import { guideTargets } from './smart-guides.js'

export const rulerForms = {
  triangle: { equal: '45° 삼각자', wide: '30° · 60° 삼각자', mirror: '30° · 60° 반전' },
  shape: {
    circle: '원',
    ellipse: '타원',
    rect: '사각형',
    round: '둥근 사각형',
    polygon: '정다각형',
    star: '별',
    heart: '하트',
    sector: '부채꼴',
  },
  curve: { arch: '원호', wave: '물결', french: 'S자 곡선' },
}

export const usingRuler = (s) =>
  s.sketching &&
  !s.eraseDivider &&
  s.dividerMode === 'ruler' &&
  s.ruler &&
  s.ruler.kind !== 'perspective'

export function newRuler(s, kind = 'straight') {
  const { width, height } = s.doc
  const size = Math.min(width, height, 640 / s.view.s)
  const straight = kind === 'straight'
  const w = Math.max(1, Math.round(straight ? Math.min(width * 0.76, 620 / s.view.s) : size * 0.52))
  return {
    kind,
    form: Object.keys(rulerForms[kind] ?? {})[0],
    x: clamp(s.view.center?.x ?? width / 2, 0, width),
    y: clamp(s.view.center?.y ?? height / 2, 0, height),
    w,
    h: Math.max(1, Math.round(straight ? Math.min(70 / s.view.s, height * 0.24) : w * 0.65)),
    angle: 0,
    locked: false,
    sides: 6,
  }
}

export const adjustableHeight = (r) =>
  r.kind === 'curve' || ['ellipse', 'rect', 'round'].includes(r.form)

const rad = Math.PI / 180
function world(r, x, y) {
  const c = Math.cos(r.angle * rad),
    t = Math.sin(r.angle * rad)
  return { x: r.x + c * x - t * y, y: r.y + t * x + c * y }
}

function outline({ kind, form, sides, w, h }) {
  const path = (d) => new paper.Path({ pathData: d, insert: false })
  if (kind === 'triangle') {
    const height = form === 'equal' ? w : w / Math.sqrt(3)
    return path(`M0 0H${w}L${form === 'mirror' ? w : 0} ${-height}Z`)
  }
  if (form === 'polygon' || form === 'star') {
    const star = form === 'star'
    const n = star ? 10 : sides
    const segments = Array.from({ length: n }, (_, j) => {
      const a = (2 * Math.PI * j) / n
      const radius = star && j % 2 ? 0.45 : 1
      return [Math.sin(a) * radius, -Math.cos(a) * radius]
    })
    return new paper.Path({ segments, closed: true, insert: false })
  }
  if (form === 'circle' || form === 'ellipse')
    return new paper.Path.Ellipse({ rectangle: [0, 0, w, form === 'circle' ? w : h], insert: false })
  if (form === 'rect' || form === 'round')
    return new paper.Path.Rectangle({
      rectangle: [0, 0, w, h],
      radius: form === 'round' ? Math.min(w, h) * 0.2 : 0,
      insert: false,
    })
  return path(
    {
      arch: 'M0 50A50 50 0 0 1 100 50',
      wave: 'M0 50C35 -65 65 165 100 50',
      french: 'M0 100C-5 20 105 80 100 0',
      heart: 'M50 94C42 84 0 57 0 28C0 0 35 -11 50 14C65 -11 100 0 100 28C100 57 58 84 50 94Z',
      sector: 'M50 50L0 0A70.710678 70.710678 0 0 1 100 0Z',
    }[form],
  )
}

// Keep the displayed edge, hit testing, partial traces and full stamps on the
// same Bézier path. Tool settings are replaced, never mutated, during a drag.
const cache = new WeakMap()
export function rulerGeometry(r) {
  if (cache.has(r)) return cache.get(r)
  const { w, angle, x, y } = r
  let h = r.h,
    paths
  if (r.kind === 'straight') {
    paths = [-h / 2, h / 2].map(
      (v) => new paper.Path.Line({ from: [-w / 2, v], to: [w / 2, v], insert: false }),
    )
  } else {
    const path = outline(r)
    const scale = w / path.bounds.width
    path.scale(scale, adjustableHeight(r) ? h / path.bounds.height : scale)
    path.position = [0, 0]
    h = path.bounds.height
    paths = [path]
  }
  const edges = paths.map((path) => {
    path.rotate(angle, [0, 0])
    path.translate([x, y])
    return path.pathData
  })
  const bounds = paths.length === 1 ? paths[0].bounds : paths[0].bounds.unite(paths[1].bounds)
  const geometry = { h, edges, bounds }
  cache.set(r, geometry)
  return geometry
}

export function rulerHandles(r, px) {
  const a = r.w / 2,
    b = rulerGeometry(r).h / 2
  if (r.kind === 'straight') return { left: world(r, -a, 0), right: world(r, a, 0) }
  const handles = { scale: world(r, a + 15 * px, b + 15 * px) }
  if (!r.locked) handles.rotate = world(r, 0, -b - 25 * px)
  return handles
}

export function rulerHit(r, p, tolerance, px) {
  for (const [handle, q] of Object.entries(rulerHandles(r, px)))
    if (dist(p, q) < (tolerance + 4) * px) return { handle }
  const { edges } = rulerGeometry(r)
  const edge = nearestDivider(edges, p, tolerance * px)
  if (!edge) return { handle: 'move' }
  const point = targets(edges)[edge.index].getNearestPoint([p.x, p.y])
  return { edge: edge.index, point: { x: point.x, y: point.y } }
}

export function startRuler(s, drag) {
  const r = s.ruler
  const hit = rulerHit(r, drag.p, drag.tolerance, 1 / s.view.s)
  if (hit.handle) {
    drag.handle = hit.handle
    if (s.smartGuides !== false) drag.targets = guideTargets(s.doc, [], { dividers: s.showDividers })
  } else {
    drag.project = guideAssist(rulerGeometry(r).edges, hit.edge, s.view.s, 1)
    drag.project(drag.p)
  }
  drag.ruler = r
  return drag
}

function angleOf(x, y, shift) {
  const value = Math.atan2(y, x) / rad
  const snap = Math.round(value / 15) * 15
  return shift || Math.abs(snap - value) < 2 ? snap : Math.round(value * 10) / 10
}

export function adjustRuler({ ruler: r, handle, p: start }, p, shift, doc) {
  const dx = p.x - start.x,
    dy = p.y - start.y
  const max = Math.ceil(Math.hypot(doc.width, doc.height) * 2)
  const min = Math.min(12, r.w)
  if (handle === 'move')
    return { ...r, x: clamp(r.x + dx, 0, doc.width), y: clamp(r.y + dy, 0, doc.height) }
  if (handle === 'rotate') {
    const delta = Math.atan2(p.y - r.y, p.x - r.x) - Math.atan2(start.y - r.y, start.x - r.x)
    const angle = r.angle * rad + delta
    return { ...r, angle: angleOf(Math.cos(angle), Math.sin(angle), shift) }
  }
  if (handle === 'scale') {
    const factor = dist(p, r) / Math.max(1, dist(start, r))
    const w = clamp(r.w * factor, min, max)
    return { ...r, w, h: clamp((r.h * w) / r.w, 1, max) }
  }
  // Either end pivots around the opposite end. Locking the angle constrains
  // the moving handle to the original axis even if the pointer wanders.
  const sign = handle === 'right' ? 1 : -1
  const fixed = world(r, (-sign * r.w) / 2, 0)
  const x = r.w * Math.cos(r.angle * rad) + sign * dx
  const y = r.w * Math.sin(r.angle * rad) + sign * dy
  const angle = r.locked ? r.angle : angleOf(x, y, shift)
  const w = clamp(x * Math.cos(angle * rad) + y * Math.sin(angle * rad), min, max)
  return { ...r, w, angle, ...world({ ...fixed, angle }, (sign * w) / 2, 0) }
}
