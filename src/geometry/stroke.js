import { clamp, ellipse, fmt, length, pos, reducePoints, smoothNodes, unit, xy } from './common.js'
import { appendSegments } from './curves.js'

function nibRadius(p, width, nx, ny) {
  const pressure = 0.16 + clamp(p.p) * 1.68
  const tilt = clamp(Math.abs(nx * p.tiltX + ny * p.tiltY) / 90)
  return (width / 2) * pressure * (1 + tilt * 0.85)
}

function dot(p, width, flat) {
  const rx = nibRadius(p, width, 1, 0),
    ry = nibRadius(p, width, 0, 1)
  const { x, y } = p
  if (flat)
    return (
      'M' +
      xy(x - rx, y - ry) +
      'L' +
      xy(x + rx, y - ry) +
      'L' +
      xy(x + rx, y + ry) +
      'L' +
      xy(x - rx, y + ry) +
      'Z'
    )
  return ellipse(x, y, rx, ry)
}

export function strokePath(points, width, smoothing = 0.5, tip = 'round') {
  if (!points?.length || !(width > 0)) return ''
  const source = []
  for (const { x, y, p = 0.5, tiltX = 0, tiltY = 0 } of points) {
    if (source.length && length(source.at(-1), { x, y }) < 0.05) continue
    source.push({ x, y, p, tiltX, tiltY })
  }
  if (source.length < 2) return dot(source[0], width, tip === 'flat')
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
  const line = [{ ...filtered[0], distance: 0 }]
  let distance = 0
  for (let i = 1; i < n; ++i) {
    const a = filtered[i - 1],
      b = filtered[i],
      len = length(a, b)
    if (len < 0.001) continue
    // A single long pointer move must still have an interior taper.
    const count =
      tip === 'taper' ? Math.min(Math.ceil(len / Math.max(width / 2, 2)), n === 2 ? 64 : 16) : 1
    const steps = tip === 'taper' && n === 2 ? Math.max(8, count) : count
    for (let j = 1; j <= steps; ++j) {
      const t = j / steps
      line.push({
        x: a.x + t * (b.x - a.x),
        y: a.y + t * (b.y - a.y),
        p: a.p + t * (b.p - a.p),
        tiltX: a.tiltX + t * (b.tiltX - a.tiltX),
        tiltY: a.tiltY + t * (b.tiltY - a.tiltY),
        distance: distance + t * len,
      })
    }
    distance += len
  }
  if (!distance) return dot(source[0], width, tip === 'flat')
  const one = [],
    two = []
  const taper = Math.min(distance * 0.42, width * 3.5)
  for (let i = 0; i < line.length; ++i) {
    const p = line[i]
    const prev = i ? unit(line[i - 1], p) : unit(p, line[i + 1])
    const next = i + 1 < line.length ? unit(p, line[i + 1]) : prev
    const angle = Math.atan2(prev.x * next.y - prev.y * next.x, prev.x * next.x + prev.y * next.y)
    const fade =
      tip === 'taper'
        ? Math.sin((Math.PI / 2) * clamp(Math.min(p.distance, distance - p.distance) / taper))
        : 1
    const sharp =
      Math.abs(angle) > 0.85 ||
      (i &&
        i + 1 < line.length &&
        Math.abs(angle) * nibRadius(p, width, 0, 0) * fade >
          0.35 * (line[i + 1].distance - line[i - 1].distance))
    const sides = sharp ? Math.max(2, Math.ceil(Math.abs(angle) / 0.5)) : 0
    // Rotate the nib through a turn instead of allowing a miter to spike.
    for (let j = 0; j <= sides; ++j) {
      const a = Math.atan2(prev.y, prev.x) + angle * (sides ? j / sides : 0.5)
      const nx = Math.sin(a),
        ny = -Math.cos(a)
      const r = nibRadius(p, width, nx, ny) * fade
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
    if (tip === 'taper') return ''
    if (tip !== 'round') return 'L' + pos(b)
    const r = fmt(length(a, b) / 2)
    return 'A' + r + ' ' + r + ' 0 0 1 ' + pos(b)
  }
  return (
    'M' + pos(one[0]) + rail(one) + cap(one.at(-1), two[0]) + rail(two) + cap(two.at(-1), one[0]) + 'Z'
  )
}
