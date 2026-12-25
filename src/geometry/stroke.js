import { clamp, ellipse, fmt, length, pos, reducePoints, smoothNodes, unit, xy } from './common.js'
import { appendSegments } from './curves.js'

function nibRadius(p, width, nx, ny) {
  const pressure = 0.16 + clamp(p.p) * 1.68
  const tilt = clamp(Math.abs(nx * p.tiltX + ny * p.tiltY) / 90)
  return (width / 2) * pressure * (1 + tilt * 0.85)
}

function dot(p, width) {
  return ellipse(p.x, p.y, nibRadius(p, width, 1, 0), nibRadius(p, width, 0, 1))
}

// Eraser previews and committed cuts use the same pressure and tilt profile.
export function eraserPath(points, width, smoothing = 0.55) {
  if (!points?.length || !(width > 0)) return ''
  const source = []
  for (const { x, y, p = 0.5, tiltX = 0, tiltY = 0 } of points) {
    if (source.length && length(source.at(-1), { x, y }) < 0.05) continue
    source.push({ x, y, p, tiltX, tiltY })
  }
  if (source.length < 2) return dot(source[0], width)
  // Symmetric, distance-dependent filtering keeps the nib centered under
  // the pointer regardless of pen sampling rate. Preserve the endpoints.
  const weight = clamp(smoothing)
  const n = source.length
  const filtered = source.slice()
  if (weight > 0) {
    const radius = (5 + Math.min(width, 32) / 3) * weight
    const mix = (a, b, t) => ({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      p: a.p + (b.p - a.p) * t,
      tiltX: a.tiltX + (b.tiltX - a.tiltX) * t,
      tiltY: a.tiltY + (b.tiltY - a.tiltY) * t,
    })
    for (let i = 1; i < n - 1; ++i) {
      filtered[i] = mix(source[i], filtered[i - 1], Math.exp(-length(source[i], source[i - 1]) / radius))
    }
    for (let i = n - 2; i > 0; --i) {
      filtered[i] = mix(
        filtered[i],
        filtered[i + 1],
        Math.exp(-length(source[i], source[i + 1]) / radius),
      )
    }
  }
  const line = [filtered[0]]
  for (let i = 1; i < n; i++) {
    if (length(line.at(-1), filtered[i]) >= 0.001) line.push(filtered[i])
  }
  if (line.length === 1) return dot(source[0], width)
  const one = [],
    two = []
  for (let i = 0; i < line.length; ++i) {
    const p = line[i]
    const prev = i ? unit(line[i - 1], p) : unit(p, line[i + 1])
    const next = i + 1 < line.length ? unit(p, line[i + 1]) : prev
    const angle = Math.atan2(prev.x * next.y - prev.y * next.x, prev.x * next.x + prev.y * next.y)
    const sharp =
      Math.abs(angle) > 0.85 ||
      (i &&
        i + 1 < line.length &&
        Math.abs(angle) * nibRadius(p, width, 0, 0) >
          0.35 * (length(p, line[i - 1]) + length(p, line[i + 1])))
    const sides = sharp ? Math.max(2, Math.ceil(Math.abs(angle) / 0.5)) : 0
    // Rotate the nib through a turn instead of allowing a miter to spike.
    for (let j = 0; j <= sides; ++j) {
      const a = Math.atan2(prev.y, prev.x) + angle * (sides ? j / sides : 0.5)
      const nx = Math.sin(a),
        ny = -Math.cos(a)
      const r = nibRadius(p, width, nx, ny)
      if (!sides || angle > 0 || j === 0 || j === sides) one.push({ x: p.x + nx * r, y: p.y + ny * r })
      else if (j === 1) one.push({ x: p.x, y: p.y })
      if (!sides || angle < 0 || j === 0 || j === sides) two.push({ x: p.x - nx * r, y: p.y - ny * r })
      else if (j === 1) two.push({ x: p.x, y: p.y })
    }
  }
  two.reverse()
  function rail(points) {
    const simple = reducePoints(points, Math.min(width * 0.02, 0.08 + 0.28 * weight))
    const nodes = smoothNodes(simple, 0.7 + 0.3 * weight, false)
    return appendSegments(nodes, false)
  }
  function cap(a, b) {
    const r = fmt(length(a, b) / 2)
    return 'A' + r + ' ' + r + ' 0 0 1 ' + pos(b)
  }
  return (
    'M' + pos(one[0]) + rail(one) + cap(one.at(-1), two[0]) + rail(two) + cap(two.at(-1), one[0]) + 'Z'
  )
}
