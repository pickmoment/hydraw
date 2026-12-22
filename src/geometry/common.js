export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
export const fmt = (n) => Math.round(n * 1000) / 1000
export const xy = (x, y) => fmt(x) + ' ' + fmt(y)
export const pos = (a) => xy(a.x, a.y)
export const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

export function unit(a, b) {
  const l = length(a, b) || 1
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }
}

export function ellipse(x, y, rx, ry, c = 1, s = 0) {
  const k = 0.55228475
  const p = (u, v) => xy(x + c * rx * u - s * ry * v, y + s * rx * u + c * ry * v)
  return (
    'M' +
    p(1, 0) +
    'C' +
    p(1, k) +
    ' ' +
    p(k, 1) +
    ' ' +
    p(0, 1) +
    'C' +
    p(-k, 1) +
    ' ' +
    p(-1, k) +
    ' ' +
    p(-1, 0) +
    'C' +
    p(-1, -k) +
    ' ' +
    p(-k, -1) +
    ' ' +
    p(0, -1) +
    'C' +
    p(k, -1) +
    ' ' +
    p(1, -k) +
    ' ' +
    p(1, 0) +
    'Z'
  )
}

// Iterative Ramer-Douglas-Peucker also handles long and highly jagged outlines.
export function reducePoints(points, tolerance) {
  const n = points.length
  if (n <= 2) return points
  const keep = new Uint8Array(n)
  keep[0] = keep[n - 1] = 1
  const ranges = [0, n - 1]
  while (ranges.length) {
    const j = ranges.pop(),
      i = ranges.pop(),
      a = points[i],
      b = points[j]
    const dx = b.x - a.x,
      dy = b.y - a.y,
      l2 = dx * dx + dy * dy || 1
    let split = -1,
      error = tolerance * tolerance
    for (let k = i + 1; k < j; ++k) {
      const x = points[k].x - a.x,
        y = points[k].y - a.y
      const t = clamp((dx * x + dy * y) / l2)
      const dev = (x - t * dx) ** 2 + (y - t * dy) ** 2
      if (dev > error) {
        error = dev
        split = k
      }
    }
    if (split >= 0) {
      keep[split] = 1
      ranges.push(i, split, split, j)
    }
  }
  return points.filter((_, i) => keep[i])
}

export function smoothNodes(simple, smooth, closed) {
  // Weight the two handles independently to avoid loops where the
  // adjacent chords have very different lengths.
  return simple.map((p, i) => {
    const a = !closed && !i ? p : simple.at(i - 1)
    const b = !closed && i === simple.length - 1 ? p : simple[(i + 1) % simple.length]
    const l = length(a, p) || 1,
      r = length(p, b) || 1
    const dot = ((p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y)) / (l * r)
    const { x, y } = unit(a, b)
    const k = dot < 0.25 ? 0 : smooth / 3
    const hl = k * Math.min(l, 2 * r),
      hr = k * Math.min(r, 2 * l)
    return { ...p, inX: p.x - x * hl, inY: p.y - y * hl, outX: p.x + x * hr, outY: p.y + y * hr }
  })
}
