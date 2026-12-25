import { targets } from './divider-snap.js'

// The cache belongs to the immutable path array, so a change to any crossing
// invalidates all offsets for that layer. Only compute the hovered path.
const cache = new WeakMap()
const epsilon = 1e-5

function intersections(path, group) {
  const offsets = []
  for (const other of group) {
    if (other !== path && !other.bounds.intersects(path.bounds, epsilon)) continue
    for (const hit of path.getIntersections(other)) {
      if (hit.hasOverlap()) return []
      offsets.push(hit.offset)
      if (other === path) offsets.push(hit.intersection.offset)
    }
  }
  const length = path.length
  const sorted = offsets.map((o) => (path.closed && o > length - epsilon ? 0 : o)).sort((a, b) => a - b)
  return sorted.filter(
    (offset, i) =>
      (path.closed || (offset > epsilon && offset < length - epsilon)) &&
      (!i || offset - sorted[i - 1] > epsilon),
  )
}

// Keep uncut Bézier handles. Opening a loop at the preceding intersection
// also handles arcs spanning the original start point.
export function dividerSection(paths, index, point, guard = 0) {
  const group = targets(paths)
  const path = group[index]
  if (!cache.has(paths)) cache.set(paths, new Map())
  const byIndex = cache.get(paths)
  if (!byIndex.has(index)) byIndex.set(index, { cuts: intersections(path, group) })
  const entry = byIndex.get(index)
  const { cuts } = entry
  if (cuts.length < (path.closed ? 2 : 1)) return null
  const offset = path.getNearestLocation([point.x, point.y]).offset
  const length = path.length
  if (
    cuts.some((cut) => {
      const distance = Math.abs(cut - offset)
      return (path.closed ? Math.min(distance, length - distance) : distance) <= Math.max(guard, epsilon)
    })
  )
    return null
  const next = cuts.findIndex((o) => o > offset)
  const start = next === 0 ? (path.closed ? cuts.at(-1) : 0) : cuts.at(next === -1 ? -1 : next - 1)
  const end = next === -1 ? (path.closed ? cuts[0] : length) : cuts[next]
  if (entry.start === start) return entry.result
  const part = path.clone({ insert: false })
  const rest = []
  let selected = part
  if (path.closed) {
    part.splitAt(start)
    rest.push(part.splitAt(end > start ? end - start : length - start + end))
  } else {
    if (end < length) rest.unshift(part.splitAt(end))
    if (start > 0) {
      selected = part.splitAt(start)
      rest.unshift(part)
    }
  }
  if (!selected?.length || rest.some((item) => !item?.length)) return null
  entry.start = start
  entry.result = { d: selected.pathData, rest: rest.map((p) => p.pathData) }
  return entry.result
}

// A stroke follows just its starting guide. Crossings never switch the
// target, and outside the attraction radius the user's motion is unmodified.
export function guideAssist(paths, index, zoom, strength) {
  const path = targets(paths)[index]
  return (p) => {
    const loc = path.getNearestLocation([p.x, p.y])
    if (!loc || loc.distance * zoom >= 32) return p
    const t = Math.max(0, (loc.distance * zoom - 12) / 20)
    const weight = strength * (1 - t * t * (3 - 2 * t))
    return { x: p.x + (loc.point.x - p.x) * weight, y: p.y + (loc.point.y - p.y) * weight }
  }
}
