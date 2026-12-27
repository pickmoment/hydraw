import { layerVisible } from '../scene/hierarchy.js'
import { matrix } from '../scene/model.js'
import { corners } from '../scene/selection.js'
import { dist } from './coordinates.js'
import { targets } from '../geometry/divider-snap.js'

function extent(points, axis) {
  const values = points.map((p) => p[axis])
  return [Math.min(...values), Math.max(...values)]
}

const anchors = ([start, end]) => [(start + end) / 2, start, end]

// Each drag builds an index once. Coincident edges share one guide spanning
// all matching objects. Locked artwork can be used as a visual reference.
export function guideTargets(doc, originals, { edit, dividers, points, exclude } = {}) {
  const moving = new Set(originals.map(([item]) => item))
  const x = new Map(),
    y = new Map()
  function add(index, at, start, end) {
    const span = index.get(at)
    if (span) {
      span.start = Math.min(span.start, start)
      span.end = Math.max(span.end, end)
    } else index.set(at, { at, start, end })
  }
  function include(horizontal, vertical) {
    for (const at of anchors(horizontal)) add(x, at, ...vertical)
    for (const at of anchors(vertical)) add(y, at, ...horizontal)
  }
  function addPoint(p) {
    add(x, p.x, p.y, p.y)
    add(y, p.y, p.x, p.x)
  }
  include([0, doc.width], [0, doc.height])
  if (points) for (const point of points) addPoint(point)
  // Only stationary anchors on the edited path are stable alignment targets.
  if (edit) {
    const m = matrix(edit.item)
    for (const { nodes } of edit.contours)
      for (const node of nodes) {
        if (edit.selected.has(node)) continue
        addPoint(m.transformPoint(node))
      }
  }
  for (const layer of doc.layers) {
    if (!layerVisible(layer)) continue
    if (dividers && layer.dividers)
      for (const [i, path] of targets(layer.dividers).entries()) {
        if (layer === exclude?.layer && i === exclude.index) continue
        const { bounds } = path
        include([bounds.left, bounds.right], [bounds.top, bounds.bottom])
        if (dividers === 'nodes') for (const segment of path.segments) addPoint(segment.point)
      }
    for (const item of layer.items) {
      if (moving.has(item) || !item.d || item.opacity === 0) continue
      const points = corners(item)
      const horizontal = extent(points, 'x')
      const vertical = extent(points, 'y')
      if (horizontal[1] < 0 || vertical[1] < 0 || horizontal[0] > doc.width || vertical[0] > doc.height)
        continue
      include(horizontal, vertical)
    }
  }
  const sorted = (index) => [...index.values()].sort((a, b) => a.at - b.at)
  return { x: sorted(x), y: sorted(y) }
}

// Limit visual hints to the closest match per axis. The tolerance stays in
// screen pixels and never changes the pointer position or the item matrix.
function nearest(index, values, tolerance) {
  let match
  for (const [k, value] of values.entries()) {
    let left = 0,
      right = index.length
    while (left < right) {
      const mid = (left + right) >>> 1
      if (index[mid].at < value) left = mid + 1
      else right = mid
    }
    for (const candidate of [index[left], index[left - 1]]) {
      if (!candidate) continue
      const distance = Math.abs(candidate.at - value)
      if (distance >= tolerance) continue
      match = { target: candidate, k }
      tolerance = distance
      if (!distance) return match
    }
  }
  return match
}

function guide(axis, match, span, px, extension = 5) {
  if (!match) return ''
  const { at, start, end } = match.target
  const from = Math.min(start, span[0]) - extension * px
  const to = Math.max(end, span[1]) + extension * px
  const path = axis === 'x' ? `M${at} ${from}V${to}` : `M${from} ${at}H${to}`
  return `<path data-smart-guide="${axis}" d="${path}" stroke="#df3982" stroke-width="${1.3 * px}" fill="none"/>`
}

export function nodeOverlay(points, targets, px, extension) {
  function line(axis, other) {
    const match = nearest(
      targets[axis],
      points.map((p) => p[axis]),
      3 * px,
    )
    if (!match) return ''
    const at = points[match.k][other]
    return guide(axis, match, [at, at], px, extension)
  }
  return line('x', 'y') + line('y', 'x')
}

export function alignmentOverlay(x, y, targets, px) {
  return (
    guide('x', nearest(targets.x, anchors(x), 3 * px), y, px) +
    guide('y', nearest(targets.y, anchors(y), 3 * px), x, px)
  )
}

export function transformOverlay(points, { targets, pointer, roomRight, screenY }, px, doc) {
  const width = Math.round(dist(points[0], points[1]))
  const height = Math.round(dist(points[0], points[3]))
  const label = `${width} × ${height} px`
  const size = 18 + label.length * 6.5
  // At high zoom the artboard can extend past the viewport on both sides.
  const room = roomRight ?? (doc.width - pointer.x) / px
  const above = screenY ?? pointer.y / px
  const left = pointer.x + (room < size + 16 ? -size - 12 : 12) * px
  const top = pointer.y + (above > 96 ? -36 : 14) * px
  return (
    alignmentOverlay(extent(points, 'x'), extent(points, 'y'), targets, px) +
    `<g data-transform-size transform="translate(${left} ${top}) scale(${px})">
      <rect width="${size}" height="24" rx="6" fill="#222943" fill-opacity=".94" stroke="#ffffff" stroke-opacity=".4"/>
      <text x="${size / 2}" y="16" text-anchor="middle" fill="white" font-size="12" font-weight="600" style="font-variant-numeric:tabular-nums">${label}</text>
    </g>`
  )
}
