import paper from 'paper'
import { clamp, length } from './common.js'

// A bilinear corner displacement plus a quadratic bend on each edge.
// Each bend peaks at the midpoint and fades to zero at the opposite edge.
export function displacement(offsets, u, v) {
  u = clamp(u)
  v = clamp(v)
  const x = 1 - u,
    y = 1 - v
  const [a, b, c, d, top, right, bottom, left] = offsets
  function axis(k) {
    return (
      y * (x * a[k] + u * b[k]) +
      v * (x * d[k] + u * c[k]) +
      4 * u * x * (y * top[k] + v * bottom[k]) +
      4 * v * y * (x * left[k] + u * right[k])
    )
  }
  return { x: axis('x'), y: axis('y') }
}

// Parse once per warp. Parameterize lines uniformly so a bent line is
// exactly representable by one cubic, including the closing side of a path.
export function prepareWarpPath(d) {
  if (!paper.project) paper.setup([1, 1])
  const path = new paper.CompoundPath({ pathData: d, insert: false })
  return path.children.map((part) => ({
    start: part.firstSegment?.point,
    closed: part.closed,
    curves: part.curves.map((curve) => {
      const v = curve.values
      if (!curve.hasHandles()) {
        for (let k = 0; k < 2; k++) {
          v[2 + k] = (2 * v[k] + v[6 + k]) / 3
          v[4 + k] = (v[k] + 2 * v[6 + k]) / 3
        }
      }
      return v
    }),
  }))
}

// Interpolate the warped points at thirds. Check the intervening samples
// in drawing units and subdivide only where the cubic misses the curve.
export function warpPath(parts, map, scale) {
  const pos = (p) => p.x + ' ' + p.y
  function segment(v, a, b, depth) {
    const at = (t) => map(paper.Curve.getPoint(v, t))
    const p = at(1 / 3),
      q = at(2 / 3)
    const handle = (k) => (18 * p[k] - 9 * q[k] - 5 * a[k] + 2 * b[k]) / 6
    const back = (k) => (18 * q[k] - 9 * p[k] - 5 * b[k] + 2 * a[k]) / 6
    const fit = [a.x, a.y, handle('x'), handle('y'), back('x'), back('y'), b.x, b.y]
    if (
      depth < 8 &&
      [0.5, 1 / 6, 5 / 6].some((t) => length(at(t), paper.Curve.getPoint(fit, t)) * scale > 0.1)
    ) {
      const [left, right] = paper.Curve.subdivide(v, 0.5)
      const mid = at(0.5)
      return segment(left, a, mid, depth + 1) + segment(right, mid, b, depth + 1)
    }
    if (paper.Curve.isStraight(fit)) return 'L' + pos(b)
    return 'C' + fit.slice(2).join(' ')
  }
  let d = ''
  for (const { start, closed, curves } of parts) {
    if (!start) continue
    let a = map(start)
    d += 'M' + pos(a)
    for (const v of curves) {
      const b = map({ x: v[6], y: v[7] })
      d += segment(v, a, b, 0)
      a = b
    }
    if (closed) d += 'Z'
  }
  return d
}
