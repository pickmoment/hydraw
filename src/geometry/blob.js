import { clamp, ellipse } from './common.js'
import { trace, outline } from './contours.js'

export function blobPath(balls, blend = 0.5, roundness = 1) {
  if (!balls?.length) return ''
  const rounding = clamp(roundness)
  const k = clamp(blend) * (0.45 + 0.67 * rounding)
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  let minRadius = Infinity,
    hasCut = false
  const shapes = []
  for (const b of balls) {
    const rx = Math.abs(b.r),
      ry = Math.abs(b.ry ?? b.r)
    if (!rx || !ry) continue
    const radians = ((b.angle || 0) * Math.PI) / 180
    const c = Math.cos(radians),
      s = Math.sin(radians)
    const square = b.shape === 'square',
      drop = b.shape === 'drop'
    const hw = (Math.abs(c * rx) + Math.abs(s * ry)) * (1 + k)
    const hh = (Math.abs(s * rx) + Math.abs(c * ry)) * (1 + k)
    if (!b.subtract) {
      left = Math.min(left, b.x - hw)
      right = Math.max(right, b.x + hw)
      top = Math.min(top, b.y - hh)
      bottom = Math.max(bottom, b.y + hh)
    } else hasCut = true
    minRadius = Math.min(minRadius, rx, ry)
    shapes.push({ ...b, c, s, square, drop, rx, ry, hw, hh })
  }
  if (left === Infinity) return ''
  if (shapes.length === 1) {
    const b = shapes[0]
    if (!b.square && !b.drop) return ellipse(b.x, b.y, b.rx, b.ry, b.c, b.s)
  }
  // Avoid losing fine details on a coarse grid when disconnected shapes
  // are far apart. A separating gap outside the kernel support is exact.
  if (shapes.length > 1 && Math.max(right - left, bottom - top) > 90 * minRadius) {
    for (const [axis, half] of [
      ['x', 'hw'],
      ['y', 'hh'],
    ]) {
      const sorted = shapes.slice().sort((a, b) => a[axis] - a[half] - (b[axis] - b[half]))
      const groups = []
      let end = -Infinity
      for (const b of sorted) {
        if (b[axis] - b[half] > end) groups.push([])
        groups.at(-1).push(b)
        end = Math.max(end, b[axis] + b[half])
      }
      if (groups.length > 1) return groups.map((g) => blobPath(g, blend, roundness)).join('')
    }
  }
  // Compact support lets each shape touch only its own part of the grid.
  // Bound the sample count even if one object is dragged far away.
  const step = Math.max(Math.min(2, minRadius / 22), (right - left) / 720, (bottom - top) / 720)
  left -= 2 * step
  top -= 2 * step
  const w = Math.ceil((right - left) / step) + 3,
    h = Math.ceil((bottom - top) / step) + 3
  const ink = new Float32Array(w * h),
    cut = hasCut ? new Float32Array(w * h) : null
  const kernel = Math.max(k, Math.min(1, (2 * step) / minRadius))
  const radius = 0.36 * rounding
  for (const { x, y, rx, ry, c, s, square, drop, hw, hh, subtract } of shapes) {
    const field = subtract ? cut : ink
    const x0 = Math.max(0, Math.floor((x - hw - left) / step) - 2)
    const y0 = Math.max(0, Math.floor((y - hh - top) / step) - 2)
    const x1 = Math.min(w - 1, Math.ceil((x + hw - left) / step) + 2)
    const y1 = Math.min(h - 1, Math.ceil((y + hh - top) / step) + 2)
    for (let j = y0; j <= y1; ++j) {
      const dy = top + j * step - y
      for (let i = x0; i <= x1; ++i) {
        const dx = left + i * step - x
        const u = (c * dx + s * dy) / rx,
          v = (c * dy - s * dx) / ry
        let dist
        if (square) {
          const a = Math.abs(u) - 1 + radius,
            b = Math.abs(v) - 1 + radius
          dist = 1 - radius + (a > 0 && b > 0 ? Math.sqrt(a * a + b * b) : Math.max(a, b))
        } else if (drop) {
          // The sides from the apex are tangent to an elliptical lower lobe.
          // Use radial distance so the support always fits inside (1+k).
          dist =
            v <= Math.abs(u) / 15
              ? 1.2 * Math.abs(u) - v
              : (0.64 * Math.sqrt(0.28 * u * u + v * v) - 0.36 * v) / 0.28
        } else dist = Math.sqrt(u * u + v * v)
        const t = 1 + (1 - dist) / kernel
        if (t <= 0) continue
        const index = j * w + i
        if (k === 0) field[index] = Math.max(field[index], t)
        else field[index] += t * t
      }
    }
  }
  if (cut) {
    for (let i = 0; i < ink.length; ++i) {
      if (!cut[i]) continue
      const a = ink[i],
        b = 2 - cut[i]
      const smooth = k ? 0.48 * rounding : 0
      const overlap = Math.max(0, smooth - Math.abs(a - b))
      ink[i] = Math.min(a, b) - (smooth ? (overlap * overlap) / (4 * smooth) : 0)
    }
  }
  return trace(ink, w, h, 1, left, top, step)
    .map((p) => outline(p, step * 0.24, 0.7 + 0.3 * rounding))
    .join('')
}
