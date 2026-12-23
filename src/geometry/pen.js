import paper from 'paper'
import { clamp, ellipse, fmt, length, smoothNodes, unit, xy } from './common.js'
import { nodesPath } from './curves.js'

// The centerline is independent of nib size and style. Keep raw device
// samples for re-filtering and for the pressure profile after node edits.
export const penKinds = {
  round: '기본 펜',
  pencil: '연필',
  taper: '붓펜',
  flat: '캘리그래피',
  marker: '마커',
  highlight: '형광펜',
}
export const penDefaults = {
  tip: 'round',
  size: 12,
  opacity: 1,
  smoothing: 0.55,
  dash: 'solid',
  cap: 'round',
  join: 'round',
  sensitivity: 0.85,
  minimum: 0.1,
  taperStart: 0.6,
  taperEnd: 1,
  nibAngle: 35,
  aspect: 0.2,
  grain: 0.65,
  roughness: 0.4,
}
export const presets = {
  round: [12, 1],
  pencil: [5, 0.86],
  taper: [22, 1],
  flat: [26, 1],
  marker: [28, 0.72],
  highlight: [42, 0.36],
}
export function penLine(points, weight = 0.55) {
  if (!points?.length) return ''
  const filtered = points.map(({ x, y }) => ({ x, y }))
  if (weight > 0 && points.length > 2) {
    const mix = (i, j) => {
      const amount = Math.exp(-length(points[i], points[j]) / (weight * 8))
      const a = filtered[i],
        b = filtered[j]
      a.x += (b.x - a.x) * amount
      a.y += (b.y - a.y) * amount
    }
    for (let i = 1; i < points.length - 1; i++) mix(i, i - 1)
    for (let i = points.length - 2; i > 0; i--) mix(i, i + 1)
  }
  const nodes = smoothNodes(filtered, weight ? 0.7 + 0.3 * weight : 0, false)
  return nodesPath([{ nodes, closed: false }])
}

export function lineStyle(i) {
  const basic = i.tip === 'round'
  const cap = basic
    ? (i.cap ?? 'round')
    : i.tip === 'highlight'
      ? 'butt'
      : i.tip === 'marker'
        ? 'square'
        : 'round'
  const dash =
    basic && i.dash === 'dash'
      ? [3 * i.size, 2 * i.size]
      : basic && i.dash === 'dot'
        ? [0.01, 2 * i.size]
        : null
  return {
    cap: basic && i.dash === 'dot' ? 'round' : cap,
    join: basic ? (i.join ?? 'round') : 'round',
    dash,
  }
}

// Walk the two offset sides in opposite directions. Closed lines have two
// separately wound rings so there is no seam or filled interior.
function ribbon(points, closed, cap, join) {
  const last = points.length - 1
  function side(pts) {
    let d = ''
    for (let j = 0; j < pts.length; j++) {
      const p = pts[j],
        r = p.r
      const prev = closed || j ? unit(pts.at(j - 1), p) : null
      const next = closed || j < last ? unit(p, pts[(j + 1) % pts.length]) : null
      const a = prev ?? next,
        b = next ?? prev
      const nx = a.y,
        ny = -a.x
      const cross = a.x * b.y - a.y * b.x
      const f = 1 + a.x * b.x + a.y * b.y
      const to = (x, y) => {
        d += (d ? 'L' : 'M') + xy(x, y)
      }
      if (!prev || !next) {
        const extension = cap === 'square' ? r * (!prev ? -1 : 1) : 0
        to(p.x + r * nx + a.x * extension, p.y + r * ny + a.y * extension)
      } else if (f > 0.125 && (cross <= 0.025 || join === 'miter')) {
        to(p.x + (r * (nx + b.y)) / f, p.y + (r * (ny - b.x)) / f)
      } else {
        to(p.x + nx * r, p.y + ny * r)
        const dest = xy(p.x + b.y * r, p.y - b.x * r)
        if (join === 'round' && cross > 0 && r > 0.001)
          d += 'A' + fmt(r) + ' ' + fmt(r) + ' 0 0 1 ' + dest
        else d += 'L' + dest
      }
    }
    return d
  }
  const forward = side(points),
    back = side(points.slice().reverse())
  if (closed) return forward + 'Z' + back + 'Z'
  const connect = (r) => (cap === 'round' && r > 0.001 ? 'A' + fmt(r) + ' ' + fmt(r) + ' 0 0 1 ' : 'L')
  return (
    forward +
    connect(points[last].r) +
    back.slice(1) +
    connect(points[0].r) +
    forward.slice(1).split(/[LA]/, 1)[0] +
    'Z'
  )
}

function dashed(points, pattern, cap, join) {
  // Limit the number of subdivisions on extremely long imported paths.
  const total = points.reduce((sum, p, k) => (k ? sum + length(p, points[k - 1]) : 0), 0)
  const scale = Math.max(1, total / (10000 * (pattern[0] + pattern[1])))
  pattern = pattern.map((v) => v * scale)
  let left = pattern[0],
    ink = true,
    piece = [points[0]],
    d = ''
  for (let k = 1; k < points.length; k++) {
    let a = points[k - 1]
    const b = points[k]
    let gap = length(a, b)
    while (gap >= left) {
      const q = { x: a.x + ((b.x - a.x) * left) / gap, y: a.y + ((b.y - a.y) * left) / gap, r: a.r }
      if (ink) d += ribbon([...piece, q], false, cap, join)
      ink = !ink
      piece = [q]
      gap -= left
      a = q
      left = pattern[ink ? 0 : 1]
    }
    left -= gap
    if (ink && gap > 1e-6) piece.push(b)
  }
  if (ink && piece.length > 1) d += ribbon(piece, false, cap, join)
  return d
}

function pressureAt(samples) {
  if (!samples?.length) return () => 0.5
  let total = 0,
    index = 1
  const offsets = samples.map((p, i) => (i ? (total += length(p, samples[i - 1])) : 0))
  return (fraction) => {
    const at = total * fraction
    while (index < offsets.length - 1 && offsets[index] < at) index++
    const a = samples[index - 1],
      b = samples[index] ?? a
    const t = (at - offsets[index - 1]) / (offsets[index] - offsets[index - 1] || 1)
    const force = (a.p ?? 0.5) * (1 - t) + (b.p ?? 0.5) * t
    const speed = length(a, b) / Math.max(1, (b.t ?? 0) - (a.t ?? 0))
    const tilt = Math.hypot(a.tiltX || 0, a.tiltY || 0)
    return clamp(force * (1 + tilt / 300) * (1 - 0.13 * clamp(speed / 3)))
  }
}

// Reconstruct a portable painted outline from the exact editable centerline.
// Work in a circular nib's coordinates for the inclined calligraphy pen.
export function penOutline(item) {
  const i = { ...penDefaults, ...item }
  if (!i.spine || !(i.size > 0)) return ''
  if (!paper.project) paper.setup([1200, 900])
  const path = new paper.Path({ pathData: i.spine, insert: false })
  if (!path.firstSegment) return ''
  const r = i.size / 2
  const { cap, join, dash } = lineStyle(i)
  let nib
  if (i.tip === 'flat') {
    nib = new paper.Matrix().rotate(i.nibAngle).scale(1, Math.max(0.05, i.aspect))
    path.transform(nib.inverted())
  }
  const closed = path.closed
  if (path.segments.length > 1) path.flatten(0.12)
  const pts = []
  for (const { point } of path.segments) {
    if (!pts.length || length(pts.at(-1), point) > 0.001) pts.push({ x: point.x, y: point.y, r })
  }
  if (closed && pts.length > 1 && length(pts[0], pts.at(-1)) < 0.001) pts.pop()
  if (!pts.length) return ellipse(path.bounds.x, path.bounds.y, r, r)
  let d
  if (pts.length === 1) {
    const { x, y } = pts[0]
    d =
      cap === 'round'
        ? ellipse(x, y, r, r)
        : 'M' + xy(x - r, y - r) + 'h' + i.size + 'v' + i.size + 'h-' + i.size + 'Z'
  } else {
    if (closed) pts.push({ ...pts[0] })
    const brush = i.tip === 'taper',
      pencil = i.tip === 'pencil'
    if (brush || pencil) {
      const distance = pts.reduce((sum, p, j) => (j ? sum + length(p, pts[j - 1]) : 0), 0)
      const pressure = pressureAt(i.points)
      const dense = []
      let at = 0
      const step = Math.max(distance / 4000, pencil ? 1.25 : Math.min(i.size / 3, 4))
      const taper = Math.min(distance * 0.45, i.size * 3.5)
      for (let j = 1; j < pts.length; j++) {
        const a = pts[j - 1],
          b = pts[j],
          len = length(a, b)
        const count = Math.max(1, Math.ceil(len / step), brush && pts.length === 2 ? 12 : 1)
        for (let k = j === 1 ? 0 : 1; k <= count; k++) {
          const t = k / count,
            x = a.x + (b.x - a.x) * t,
            y = a.y + (b.y - a.y) * t
          const offset = at + len * t
          if (pencil) {
            const noise = Math.sin(dense.length * 347.13) * Math.cos(dense.length * 14.89)
            dense.push({ x, y, r: r * (1 + noise * 0.35 * i.roughness) })
          } else {
            const fade = (d, amount) => 1 - amount * (1 - Math.sin((clamp(d / taper) * Math.PI) / 2))
            const width = 1 + i.sensitivity * (pressure(offset / distance) * 2 - 1)
            const ends = closed ? 1 : fade(offset, i.taperStart) * fade(distance - offset, i.taperEnd)
            dense.push({ x, y, r: r * Math.max(i.minimum, width * ends) })
          }
        }
        at += len
      }
      if (closed) dense.pop()
      d = ribbon(dense, closed, cap, join)
    } else if (dash) d = dashed(pts, dash, cap, join)
    else {
      if (closed) pts.pop()
      d = ribbon(pts, closed, cap, join)
    }
  }
  if (nib) {
    const outline = new paper.CompoundPath({ pathData: d, insert: false })
    outline.transform(nib)
    return outline.pathData
  }
  return d
}
