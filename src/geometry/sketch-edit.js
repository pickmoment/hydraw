import paper from 'paper'
import { ellipse, length, pos, reducePoints, smoothNodes } from './common.js'
import { nodesPath } from './path-data.js'
import { targets, snapPrecision } from './divider-snap.js'

const clone = (path) => path.clone({ insert: false })
const project = (path, p) => path.getNearestLocation([p.x, p.y])
const data = (path) => path.getPathData(null, 9)

export function splitGuide(source, p, radius) {
  const at = project(source, p)
  if (!at || at.distance > radius) return
  const path = clone(source)
  if (path.closed) {
    path.splitAt(at.offset)
    return path.closed ? null : [data(path)]
  }
  if (Math.min(at.offset, path.length - at.offset) < snapPrecision) return
  const tail = path.splitAt(at.offset)
  if (tail) return [data(path), data(tail)]
}

function stroke(points, tolerance) {
  const nodes = smoothNodes(
    reducePoints(points, tolerance).map(({ x, y }) => ({ x, y })),
    0.8,
    false,
  )
  return new paper.Path({ pathData: nodesPath([{ nodes }]), insert: false })
}

// Both pieces already share an anchor. Keep the handles on either side of it.
function append(path, tail, smooth = false) {
  const join = path.lastSegment
  join.handleOut = tail.firstSegment.handleOut
  path.addSegments(tail.segments.slice(1))
  if (smooth) join.smooth({ type: 'catmull-rom' })
}
function closePath(path, smooth = false) {
  path.firstSegment.handleIn = path.lastSegment.handleIn
  path.removeSegment(path.segments.length - 1)
  path.closed = true
  if (smooth) path.firstSegment.smooth({ type: 'catmull-rom' })
}

// Preserve everything outside the replaced interval, including the seam of a closed path.
export function redrawGuide(source, points, radius, tolerance) {
  const a = project(source, points[0]),
    b = project(source, points.at(-1))
  if (!a || !b || Math.max(a.distance, b.distance) > radius) return
  const path = clone(source)
  let start = a.offset,
    end = b.offset
  const reverse = source.closed && Math.abs(end - start) > path.length / 2
  if (start > end !== reverse) {
    ;[start, end] = [end, start]
    points = points.toReversed()
  }
  const span = end >= start ? end - start : path.length - start + end
  if (span < tolerance * 3) return
  const patch = stroke(points.with(0, path.getPointAt(start)).with(-1, path.getPointAt(end)), tolerance)
  if (path.closed) {
    path.splitAt(start)
    const rest = path.splitAt(span)
    if (!rest) return
    append(patch, rest)
    closePath(patch)
    if (patch.segments.length < 3) return
    return data(patch)
  }
  const rest = end < path.length - snapPrecision ? path.splitAt(end) : null
  if (rest) append(patch, rest)
  if (start < snapPrecision) return data(patch)
  path.splitAt(start)
  append(path, patch)
  return data(path)
}

export function extendGuide(paths, index, side, points, { radius, tolerance, smooth, canMerge }) {
  const originals = targets(paths)
  const source = originals[index]
  if (source.closed) return
  const path = clone(source)
  if (side === 0) path.reverse()
  const end = points.at(-1)
  let best = radius,
    target,
    merge,
    flip
  function consider(point, i, reverse) {
    const distance = length(point, end)
    if (distance > best) return
    best = distance
    target = point
    merge = i
    flip = reverse
  }
  if (radius) {
    for (const [i, other] of originals.entries()) {
      if (i === index || other.closed || !other.segments.length) continue
      consider(other.firstSegment.point, i, false)
      consider(other.lastSegment.point, i, true)
    }
    consider(path.firstSegment.point, index, false)
  }
  const next = stroke(points.with(0, path.lastSegment.point).with(-1, target ?? end), tolerance)
  if (next.length < tolerance * 2) return
  append(path, next, smooth)
  const changes = new Map()
  if (merge === index) {
    if (path.segments.length < 4) return
    closePath(path, smooth)
  } else if (merge !== undefined && canMerge(merge)) {
    const other = clone(originals[merge])
    if (flip) other.reverse()
    append(path, other, smooth)
    changes.set(merge, [])
  }
  if (side === 0) path.reverse()
  changes.set(index, [data(path)])
  return { changes, target }
}

export function crossedGuides(paths, a, b, radius) {
  const line = new paper.Path.Line({ from: [a.x, a.y], to: [b.x, b.y], insert: false })
  const hits = []
  for (const [i, path] of targets(paths).entries()) {
    if (!path.bounds.intersects(line.bounds, radius)) continue
    if (path.getIntersections(line).length || project(path, b)?.distance <= radius) hits.push(i)
  }
  return hits
}

// Only exact copies, including reverse strokes. A partial overlap may be intentional.
export function redundantGuides(paths, indices, minLength) {
  const originals = targets(paths),
    seen = new Set(),
    changes = new Map()
  for (const i of indices) {
    const path = originals[i]
    if (path.length < minLength || seen.has(data(path))) {
      changes.set(i, [])
      continue
    }
    seen.add(data(path))
    const reverse = clone(path)
    reverse.reverse()
    seen.add(data(reverse))
  }
  return changes
}

export function heldShape(points, scale) {
  const a = points[0],
    b = points.at(-1)
  let left = a.x,
    right = a.x,
    top = a.y,
    bottom = a.y,
    travel = 0
  for (const [i, p] of points.entries()) {
    left = Math.min(left, p.x)
    right = Math.max(right, p.x)
    top = Math.min(top, p.y)
    bottom = Math.max(bottom, p.y)
    if (i) travel += length(points[i - 1], p)
  }
  const w = right - left,
    h = bottom - top,
    diagonal = Math.hypot(w, h)
  if (diagonal * scale < 24) return
  if (
    length(a, b) > diagonal * 0.85 &&
    travel < length(a, b) * 1.15 &&
    reducePoints(points, Math.max(3 / scale, diagonal * 0.065)).length === 2
  )
    return 'M' + pos(a) + 'L' + pos(b)
  if (
    points.length < 5 ||
    Math.min(w, h) * scale < 12 ||
    length(a, b) > diagonal * 0.19 ||
    travel < 1.35 * (w + h) ||
    travel > 2.6 * (w + h)
  )
    return
  const x = (left + right) / 2,
    y = (top + bottom) / 2
  const samples = points.map((p) => [Math.abs(((p.x - x) * 2) / w), Math.abs(((p.y - y) * 2) / h)])
  if (
    [
      [left, top],
      [left, bottom],
      [right, top],
      [right, bottom],
    ].every(([cx, cy]) => points.some((p) => Math.hypot((p.x - cx) / w, (p.y - cy) / h) < 0.13)) &&
    samples.every(([u, v]) => Math.max(u, v) > 0.73)
  )
    return 'M' + pos({ x: left, y: top }) + 'H' + right + 'V' + bottom + 'H' + left + 'Z'
  if (samples.every(([u, v]) => Math.abs(Math.hypot(u, v) - 1) < 0.22)) {
    if (Math.abs(w - h) < 0.09 * Math.max(w, h)) return ellipse(x, y, (w + h) / 4, (w + h) / 4)
    return ellipse(x, y, w / 2, h / 2)
  }
}
