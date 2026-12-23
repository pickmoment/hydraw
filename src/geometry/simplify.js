import paper from 'paper'
import { clamp, length } from './common.js'
import { fitSpan, nodesPath, spanNodes } from './curves.js'

// Sample the curve itself, including the space between anchors. Fitting only
// the anchors would silently straighten loops, rounded caps and long handles.
const steps = 8
function sampleContour(path, fixed) {
  const curves = path.curves
  const n = curves.length
  if (n < (path.closed ? 4 : 2)) return
  const points = [{ x: curves[0].point1.x, y: curves[0].point1.y, at: 0 }]
  const boundaries = new Set([0])
  for (let j = 0; j < n; j++) {
    const curve = curves[j]
    const start = points.at(-1)
    const straight = curve.isStraight()
    const out = curve.getTangentAtTime(0)
    const end = curve.getTangentAtTime(1)
    start.out = out
    // Keep abrupt turns as independent handles on the original corner.
    if (j && start.in.dot(out) > -0.83) boundaries.add(j)
    for (let k = 1; k <= steps; k++) {
      const t = k / steps
      const p = straight
        ? { x: start.x + (curve.point2.x - start.x) * t, y: start.y + (curve.point2.y - start.y) * t }
        : curve.getPointAtTime(t)
      const prev = points.at(-1)
      points.push({ x: p.x, y: p.y, at: prev.at + length(prev, p) })
    }
    points.at(-1).in = end.negate()
    if (fixed?.has(j) || points.at(-1).at === start.at) {
      boundaries.add(j)
      boundaries.add(j + 1)
    }
  }
  const fits = new Map()
  return {
    path,
    points,
    breaks: [...boundaries.add(n)],
    fit(i, j) {
      const key = i * n + j
      if (!fits.has(key)) fits.set(key, fitSpan(points, i * steps, j * steps))
      return fits.get(key)
    },
  }
}

function reduceContour({ path, points, breaks, fit }, tolerance, maxSpan) {
  const curves = path.curves
  const n = curves.length
  const spans = []
  let remaining = n - (path.closed ? 3 : 1)
  for (let b = 1; b < breaks.length; b++) {
    const stack = [[breaks[b - 1], breaks[b]]]
    while (stack.length) {
      const [i, j] = stack.pop()
      if (j - i === 1) {
        // Never replace a single original Bézier by a sampled approximation.
        const c = curves[i]
        spans.push({
          i: i * steps,
          outX: c.point1.x + c.handle1.x,
          outY: c.point1.y + c.handle1.y,
          inX: c.point2.x + c.handle2.x,
          inY: c.point2.y + c.handle2.y,
        })
        continue
      }
      const candidate = fit(i, j)
      const fits = candidate.error <= tolerance * tolerance && !(path.closed && i === 0 && j === n)
      const withinSpan = j - i <= maxSpan
      if (fits && withinSpan && j - i - 1 <= remaining) {
        spans.push(candidate)
        remaining -= j - i - 1
        continue
      }
      const split =
        fits && withinSpan
          ? Math.floor((i + j) / 2)
          : clamp(Math.round(candidate.split / steps), i + 1, j - 1)
      stack.push([split, j], [i, split])
    }
  }
  if (spans.length >= n || (path.closed && spans.length < 3)) return
  const nodes = spanNodes(points, spans, path.closed)
  // Boolean outlines can contain features smaller than the drawing grid.
  // Rounding their retained anchors would move even the frozen segments.
  const d = nodesPath([{ nodes, closed: path.closed }], (x, y) => x + ' ' + y)
  if (/NaN|Infinity/.test(d)) return
  const reduced = new paper.Path({ pathData: d, insert: false })
  if (reduced.closed !== path.closed || reduced.segments.length >= path.segments.length) return
  if (
    path.closed &&
    (Math.sign(reduced.area) !== Math.sign(path.area) ||
      Math.abs(reduced.area - path.area) > Math.abs(path.area) * 0.05)
  )
    return null
  return reduced
}

// The first anchor stays fixed. Test it against the other closed contours
// to reject changes that move a hole or island across a surrounding edge.
function sameTopology(source, result, crossingCount) {
  if (crossingCount !== result.getCrossings().length) return false
  for (let i = 0; i < source.children.length; i++) {
    const a = source.children[i],
      b = result.children[i]
    if (!a.closed) continue
    for (const other of source.children) {
      if (a === other || !other.firstSegment) continue
      const p = other.firstSegment.point
      if ((a.bounds.contains(p) || b.bounds.contains(p)) && a.contains(p) !== b.contains(p)) return false
    }
  }
  return true
}

function curvesAtIntersections(intersections) {
  const fixed = new Map()
  for (const location of intersections) {
    for (const { curve, path } of [location, location.intersection]) {
      if (!fixed.has(path)) fixed.set(path, new Set())
      const indices = fixed.get(path)
      // Keep the intersection and its neighboring segments in place.
      for (const nearby of [curve.previous, curve, curve.next]) if (nearby) indices.add(nearby.index)
    }
  }
  return fixed
}

export function prepareSimplification(d) {
  if (!paper.project) paper.setup([1200, 900])
  const source = new paper.CompoundPath({ pathData: d, insert: false })
  const before = countNodes(source.children)
  const unchanged = { d, before, after: before }
  if (before < 3) return () => unchanged
  const intersections = source.getIntersections()
  const crossingCount = intersections.filter((location) => location.isCrossing()).length
  const fixed = curvesAtIntersections(intersections)
  const contours = source.children.map((path) => sampleContour(path, fixed.get(path)))
  const smallerFits = [1, 0.5, 0.25]
  return (tolerance, maxSpan = Infinity) => {
    for (const factor of smallerFits) {
      const paths = source.children.map((path, index) => {
        const contour = contours[index]
        if (!contour) return path
        const size = Math.max(path.bounds.width, path.bounds.height)
        const limit = Math.min(tolerance * factor, size * 0.015)
        for (const localFactor of smallerFits) {
          const reduced = reduceContour(contour, limit * localFactor, maxSpan)
          // A rejected area can still admit a closer fit at a smaller error.
          if (reduced !== null) return reduced ?? path
        }
        return path
      })
      if (countNodes(paths) >= before) return unchanged
      const next = paths.map((path) => path.getPathData(null, 9)).join('')
      const result = new paper.CompoundPath({ pathData: next, insert: false })
      const after = countNodes(result.children)
      if (
        after < before &&
        result.children.length === source.children.length &&
        sameTopology(source, result, crossingCount)
      )
        return { d: next, before, after }
    }
    return unchanged
  }
}

export function simplifyPath(d, tolerance = 1, maxSpan = Infinity) {
  return prepareSimplification(d)(tolerance, maxSpan)
}

const countNodes = (paths) => paths.reduce((total, path) => total + path.segments.length, 0)
