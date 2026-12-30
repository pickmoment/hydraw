import paper from 'paper'
import { length } from './common.js'
import { nodesPath } from './path-data.js'

// Keep the original paths for a whole drag. Projecting against a moving
// copy of the source would make the dragged point stick to itself.
const cache = new WeakMap()
export function targets(paths) {
  if (!cache.has(paths)) {
    cache.set(
      paths,
      paths.map((d) => new paper.Path({ pathData: d, insert: false })),
    )
  }
  return cache.get(paths)
}

// A snapped endpoint can land just off a curve when nodesPath rounds to 0.001.
export const snapPrecision = 0.001
export function endpointContacts(path, other, hits = []) {
  const contacts = []
  if (path.closed || path.segments.length < 2) return contacts
  for (const { point, index } of [path.firstSegment, path.lastSegment]) {
    if (!inRange(other, point, snapPrecision)) continue
    if (hits.some((hit) => hit.point.getDistance(point) < snapPrecision)) continue
    const match = other.getNearestLocation(point)
    if (match && match.distance < snapPrecision)
      contacts.push({ end: index === 0 ? 0 : path.length, offset: match.offset })
  }
  return contacts
}

// Sweep along x to skip disjoint bounds. Cache the components for repeated
// hover and press events until the layer's immutable divider array changes.
const connections = new WeakMap()
export function connectedDividers(paths, index) {
  if (connections.has(paths)) return connections.get(paths)[index]
  const lines = targets(paths)
  const groups = lines.map((_, i) => new Set([i]))
  const bounds = lines.map((path) => path.bounds)
  const order = [...lines.keys()].sort((a, b) => bounds[a].left - bounds[b].left)
  for (const [start, i] of order.entries()) {
    for (let k = start + 1; k < order.length; k++) {
      const j = order[k]
      if (bounds[j].left > bounds[i].right + snapPrecision) break
      if (groups[i] === groups[j] || !bounds[i].intersects(bounds[j], snapPrecision)) continue
      const a = lines[i]
      const b = lines[j]
      if (
        !a.getIntersections(b).length &&
        !endpointContacts(a, b).length &&
        !endpointContacts(b, a).length
      )
        continue
      const [large, small] =
        groups[i].size >= groups[j].size ? [groups[i], groups[j]] : [groups[j], groups[i]]
      for (const member of small) {
        large.add(member)
        groups[member] = large
      }
    }
  }
  connections.set(paths, groups)
  return groups[index]
}

export function endpoint(contour, node) {
  if (!contour || contour.closed) return false
  return node === contour.nodes[0] || node === contour.nodes.at(-1)
}

function inRange(path, point, radius) {
  const b = path.bounds
  return (
    point.x >= b.left - radius &&
    point.x <= b.right + radius &&
    point.y >= b.top - radius &&
    point.y <= b.bottom + radius
  )
}

export function nearestDivider(paths, point, radius) {
  let index = -1
  targets(paths).forEach((path, i) => {
    if (!inRange(path, point, radius)) return
    const loc = path.getNearestLocation([point.x, point.y])
    if (loc && loc.distance <= radius) {
      radius = loc.distance
      index = i
    }
  })
  return index < 0 ? null : { index, distance: radius }
}

export function nearest(paths, point, radius, index, side, draft) {
  let anchor, line
  let anchorDistance = radius,
    lineDistance = radius
  for (let i = 0; i < paths.length; i++) {
    const path = paths[i]
    if (i === index) {
      if (!path.closed && path.segments.length >= 3) {
        consider(side === 0 ? path.lastSegment.point : path.firstSegment.point)
      }
      continue
    }
    inspect(path, false)
  }
  if (draft) draft.forEach((path, i) => inspect(path, i === 0))
  function inspect(path, active) {
    if (!inRange(path, point, radius)) return
    const tip = active && path.lastSegment
    for (const segment of path.segments) if (segment !== tip) consider(segment.point)
    const loc = path.getNearestLocation([point.x, point.y])
    if (loc && loc.distance < lineDistance) {
      // Don't snap a short new segment back to its own starting point.
      if (tip && length(loc.point, tip.point) < radius) return
      line = loc.point
      lineDistance = loc.distance
    }
  }
  function consider(p) {
    const d = length(point, p)
    if (d < anchorDistance) {
      anchorDistance = d
      anchor = p
    }
  }
  const match = lineDistance < 0.001 ? line : (anchor ?? line)
  return match && { x: match.x, y: match.y }
}

// Only placed nodes belong to the draft. The pointer preview is never a
// target. Keep the draft separate from the immutable layer path cache.
function draftPaths(curve) {
  if (curve.snapPaths) return curve.snapPaths
  const pathData = nodesPath([{ nodes: curve.nodes }])
  curve.snapPaths = curve.copies.map((matrix) => {
    const path = new paper.Path({ pathData, insert: false })
    path.transform(new paper.Matrix(...matrix))
    return path
  })
  return curve.snapPaths
}

export function snapPoint(s, p, index = -1, side = 0, paths = s.currentLayer.dividers) {
  s.dividerSnapPoint = null
  if (!s.snapDividers || !s.showDividers) return p
  const curve = s.curve
  const draft = index < 0 && curve?.divider && curve.nodes.length >= 2 ? draftPaths(curve) : null
  if (paths?.length || draft)
    s.dividerSnapPoint =
      nearest(paths?.length ? targets(paths) : [], p, 9 / s.view.s, index, side, draft) ?? null
  return s.dividerSnapPoint ?? p
}

// Apply fixes in document order, so two loose ends meet at one position
// instead of swapping places. Paper keeps the handles relative to the anchor.
export function alignEndpoints(paths, indices, radius) {
  const originals = targets(paths)
  const working = originals.slice()
  const result = paths.slice()
  let changed = 0
  for (const i of indices) {
    const path = originals[i]
    if (path.closed || path.segments.length < 2) continue
    for (const side of [0, -1]) {
      const p = working[i].segments.at(side).point
      const match = nearest(working, p, radius, i, side)
      if (!match || length(p, match) < 0.001) continue
      const adjacent = working[i].segments.at(side === 0 ? 1 : -2).point
      if (length(adjacent, match) < 0.001) continue
      if (working[i] === path) working[i] = path.clone({ insert: false })
      working[i].segments.at(side).point = [match.x, match.y]
      result[i] = working[i].pathData
      changed++
    }
  }
  return { paths: result, changed }
}
