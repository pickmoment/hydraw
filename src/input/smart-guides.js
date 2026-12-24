import { layerVisible } from '../scene/hierarchy.js'
import { corners } from '../scene/selection.js'
import { dist } from './coordinates.js'

function extent(points, axis) {
  const values = points.map((p) => p[axis])
  return [Math.min(...values), Math.max(...values)]
}

const anchors = ([start, end]) => [(start + end) / 2, start, end]

// Each drag builds an index once. Coincident edges share one guide spanning
// all matching objects. Locked artwork can be used as a visual reference.
export function guideTargets(doc, originals) {
  const moving = new Set(originals.map(([item]) => item))
  const x = new Map(),
    y = new Map()
  function add(index, range, [start, end]) {
    for (const at of anchors(range)) {
      const span = index.get(at)
      if (span) {
        span.start = Math.min(span.start, start)
        span.end = Math.max(span.end, end)
      } else index.set(at, { at, start, end })
    }
  }
  function include(horizontal, vertical) {
    add(x, horizontal, vertical)
    add(y, vertical, horizontal)
  }
  include([0, doc.width], [0, doc.height])
  for (const layer of doc.layers) {
    if (!layerVisible(layer)) continue
    for (const item of layer.items) {
      if (moving.has(item) || !item.d || item.erase || item.opacity === 0) continue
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
function nearest(index, range, tolerance) {
  let match
  for (const value of anchors(range)) {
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
      match = candidate
      tolerance = distance
      if (!distance) return match
    }
  }
  return match
}

function guide(axis, index, range, span, px) {
  const match = nearest(index, range, 3 * px)
  if (!match) return ''
  const start = Math.min(match.start, span[0]) - 5 * px
  const end = Math.max(match.end, span[1]) + 5 * px
  const path = axis === 'x' ? `M${match.at} ${start}V${end}` : `M${start} ${match.at}H${end}`
  return `<path data-smart-guide="${axis}" d="${path}" stroke="#df3982" stroke-width="${1.3 * px}" fill="none"/>`
}

export function transformOverlay(points, { targets, pointer, roomRight, screenY }, px, doc) {
  const x = extent(points, 'x'),
    y = extent(points, 'y')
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
    guide('x', targets.x, x, y, px) +
    guide('y', targets.y, y, x, px) +
    `<g data-transform-size transform="translate(${left} ${top}) scale(${px})">
      <rect width="${size}" height="24" rx="6" fill="#222943" fill-opacity=".94" stroke="#ffffff" stroke-opacity=".4"/>
      <text x="${size / 2}" y="16" text-anchor="middle" fill="white" font-size="12" font-weight="600" style="font-variant-numeric:tabular-nums">${label}</text>
    </g>`
  )
}
