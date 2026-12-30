import { endpointContacts, snapPrecision, targets } from './divider-snap.js'

// The cache belongs to the immutable path array, so a change to any crossing
// invalidates all offsets for that layer. Only compute the hovered path.
const cache = new WeakMap()
const epsilon = 1e-5

function intersections(path, group) {
  const offsets = []
  for (const other of group) {
    if (other !== path && !other.bounds.intersects(path.bounds, snapPrecision)) continue
    const hits = path.getIntersections(other)
    for (const hit of hits) {
      if (hit.hasOverlap()) return null
      offsets.push(hit.offset)
      if (other === path) offsets.push(hit.intersection.offset)
    }
    if (other === path) continue
    // Rounded T junctions split the through line, but only guard the branch tip.
    for (const { offset } of endpointContacts(other, path, hits)) offsets.push(offset)
    for (const { end } of endpointContacts(path, other, hits)) offsets.push(end)
  }
  const length = path.length
  const sorted = offsets.map((o) => (path.closed && o > length - epsilon ? 0 : o)).sort((a, b) => a - b)
  return sorted.filter((offset, i) => !i || offset - sorted[i - 1] > epsilon)
}

// Keep uncut Bézier handles. Opening a loop at the preceding intersection
// also handles arcs spanning the original start point.
export function dividerSection(paths, index, point, guard = 0, { allowWhole = false } = {}) {
  const group = targets(paths)
  const path = group[index]
  if (!cache.has(paths)) cache.set(paths, new Map())
  const byIndex = cache.get(paths)
  const length = path.length
  if (!byIndex.has(index)) {
    const hits = intersections(path, group)
    // A snapped end can also round slightly past its target. Don't leave a sliver.
    const cuts = path.closed
      ? hits
      : hits?.filter((o) => o > snapPrecision && o < length - snapPrecision)
    byIndex.set(index, { hits, cuts })
  }
  const entry = byIndex.get(index)
  const { hits, cuts } = entry
  if (!hits || length < epsilon) return null
  const offset = path.getNearestLocation([point.x, point.y]).offset
  if (
    hits.some((cut) => {
      const distance = Math.abs(cut - offset)
      return (path.closed ? Math.min(distance, length - distance) : distance) <= Math.max(guard, epsilon)
    })
  )
    return null
  if (cuts.length < (path.closed ? 2 : 1)) {
    if (!allowWhole) return null
    entry.result ??= { d: paths[index], rest: [] }
    return entry.result
  }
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

// Projecting individual samples is insufficient at full strength. Fitting a
// freehand spline through them can cut corners and overshoot tight curves.
// Instead keep the interval visited on the original path, including reversals.
function lockedAssist(path) {
  const { length, closed } = path
  let first, last, low, high
  function project(p) {
    const loc = path.getNearestLocation([p.x, p.y])
    let offset = loc.offset
    if (first === undefined) first = low = high = offset
    else if (closed && length) {
      // Unwrap a crossing of the seam onto the nearest turn of the loop.
      offset += Math.round((last - offset) / length) * length
    }
    last = offset
    low = Math.min(low, offset)
    high = Math.max(high, offset)
    return { x: loc.point.x, y: loc.point.y }
  }
  project.spine = () => {
    const span = high - low
    if (span < epsilon) {
      const p = path.getPointAt(first) ?? path.firstSegment.point
      return `M${p.x} ${p.y}`
    }
    let part = path.clone({ insert: false })
    if (span < length - epsilon) {
      const start = closed ? (low + length) % length : low
      if (closed || start > epsilon) part = part.splitAt(start)
      if (part.length > span + epsilon) part.splitAt(span)
    }
    if (first - low > high - first) part.reverse()
    return part.pathData
  }
  project.span = () => high - low
  return project
}

// Partial assistance fades with screen distance. At 100% a stroke stays
// locked to the original divider, regardless of zoom or pointer distance.
export function guideAssist(paths, index, zoom, strength) {
  const path = targets(paths)[index]
  if (strength === 1) return lockedAssist(path)
  return (p) => {
    const loc = path.getNearestLocation([p.x, p.y])
    if (!loc || loc.distance * zoom >= 32) return p
    const t = Math.max(0, (loc.distance * zoom - 12) / 20)
    const weight = strength * (1 - t * t * (3 - 2 * t))
    return { x: p.x + (loc.point.x - p.x) * weight, y: p.y + (loc.point.y - p.y) * weight }
  }
}
