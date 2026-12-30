import paper from 'paper'
import { clamp, ellipse, fmt, length, smoothNodes, unit, xy } from './common.js'
import { appendSegments, nodesPath } from './curves.js'
import { variableWidth } from './pen-style.js'

// The centerline is independent of nib size and style. Keep raw device
// samples for re-filtering and for the pressure profile after node edits.
export function penLine(points, weight = 0.55) {
  if (!points?.length) return ''
  return nodesPath([{ nodes: penNodes(points, weight), closed: false }])
}

function penNodes(points, weight) {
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
  return smoothNodes(filtered, weight ? 0.7 + 0.3 * weight : 0, false)
}

export function lineStyle({ cap, join, dash }, size) {
  if (dash === 'dot') return { cap: 'round', join, dash: [0.01, 2 * size] }
  return { cap, join, dash: dash === 'dash' ? [3 * size, 2 * size] : null }
}

// A turning elliptical nib has a constant projection across the path.
// Its points of contact also shift along the tangent for oblique angles.
function turningNib(style) {
  const aspect = Math.max(0.05, style.aspect)
  const angle = style.directionOffset ?? 0
  const radians = (angle * Math.PI) / 180
  const s = Math.sin(radians),
    c = Math.cos(radians)
  const width = Math.hypot(s, aspect * c)
  return {
    width,
    aspect,
    angle,
    shift: ((aspect * aspect - 1) * s * c) / width,
    depth: aspect / width,
  }
}

// Walk the two offset sides in opposite directions. Closed lines have two
// separately wound rings so there is no seam or filled interior.
function ribbonSides(points, closed, cap, join, skipStart, skipEnd, nib) {
  const last = points.length - 1
  const position = nib?.position ?? xy
  function side(pts, skipFirst, skipLast) {
    let d = ''
    const end = skipLast ? last : pts.length
    for (let j = skipFirst ? 1 : 0; j < end; j++) {
      const p = pts[j],
        r = p.r * (nib?.width ?? 1)
      const prev = closed || j ? unit(pts.at(j - 1), p) : null
      const next = closed || j < last ? unit(p, pts[(j + 1) % pts.length]) : null
      const a = prev ?? next,
        b = next ?? prev
      const nx = a.y,
        ny = -a.x
      const cross = a.x * b.y - a.y * b.x
      const f = 1 + a.x * b.x + a.y * b.y
      const to = (x, y) => {
        d += (j ? 'L' : 'M') + position(x, y)
      }
      if (!prev || !next) {
        const extension =
          cap === 'square'
            ? p.r * (nib?.depth ?? 1) * (!prev ? -1 : 1)
            : cap === 'round'
              ? p.r * (nib?.shift ?? 0)
              : 0
        to(p.x + r * nx + a.x * extension, p.y + r * ny + a.y * extension)
      } else if (f > 0.125 && (cross <= 0.025 || join === 'miter')) {
        to(p.x + (r * (nx + b.y)) / f, p.y + (r * (ny - b.x)) / f)
      } else {
        to(p.x + nx * r, p.y + ny * r)
        const dest = position(p.x + b.y * r, p.y - b.x * r)
        if (join === 'round' && cross > 0 && r > 0.001) d += arc(r, nib?.width ? null : nib) + dest
        else d += 'L' + dest
      }
    }
    return d
  }
  return {
    forward: side(points, skipStart, skipEnd),
    back: side(points.slice().reverse(), skipEnd, skipStart),
  }
}

function arc(r, nib) {
  return 'A' + fmt(r) + ' ' + fmt(r * (nib?.aspect ?? 1)) + ' ' + (nib?.angle ?? 0) + ' 0 1 '
}

function ribbon(points, closed, cap, join, prefix, nib) {
  const { forward, back } = ribbonSides(points, closed, cap, join, !!prefix, false, nib)
  if (closed) return forward + 'Z' + back + 'Z'
  const connect = (p, q) => {
    if (cap !== 'round' || p.r <= 0.001) return 'L'
    if (!nib?.width) return arc(p.r, nib)
    const heading = (Math.atan2(p.y - q.y, p.x - q.x) * 180) / Math.PI
    return arc(p.r, { aspect: nib.aspect, angle: fmt(heading + nib.angle) })
  }
  return (
    (prefix?.forward ?? '') +
    forward +
    connect(points.at(-1), points.at(-2)) +
    back.slice(1) +
    (prefix?.back ?? '') +
    connect(prefix?.start ?? points[0], prefix?.next ?? points[1]) +
    (prefix?.forward ?? forward).slice(1).split(/[LA]/, 1)[0] +
    'Z'
  )
}

function dashed(points, pattern, cap, join, measure, nib) {
  // Limit the number of subdivisions on extremely long imported paths.
  const total = points.reduce((sum, p, k) => (k ? sum + measure(p, points[k - 1]) : 0), 0)
  const scale = Math.max(1, total / (10000 * (pattern[0] + pattern[1])))
  pattern = pattern.map((v) => v * scale)
  let left = pattern[0],
    ink = true,
    piece = [points[0]],
    d = ''
  for (let k = 1; k < points.length; k++) {
    let a = points[k - 1]
    const b = points[k]
    let gap = measure(a, b)
    while (gap >= left) {
      const t = left / gap
      const q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, r: a.r + (b.r - a.r) * t }
      if (ink) d += ribbon([...piece, q], false, cap, join, null, nib)
      ink = !ink
      piece = [q]
      gap -= left
      a = q
      left = pattern[ink ? 0 : 1]
    }
    left -= gap
    if (ink && gap > 1e-6) piece.push(b)
  }
  if (ink && piece.length > 1) d += ribbon(piece, false, cap, join, null, nib)
  return d
}

// The smoothing filter's influence decays as exp(-travel / (8 * weight)).
// Keep 24 decay lengths plus a neighbour for the cubic tangent at either
// end of the reusable region. Input samples are at least 0.65 units apart.
function overlapStart(points, index, weight) {
  let i = Math.max(0, index - 1)
  let remaining = 24 * 8 * weight
  while (i && remaining > 0) {
    remaining -= length(points[i], points[i - 1])
    i--
  }
  return i
}

// Transform each new vertex and circular arc directly into drawing coordinates.
// Only the final outline needs Paper's full conversion to editable curves.
function previewNib(style) {
  let { aspect, nibAngle: angle } = style
  if (aspect >= 1) return
  if (style.followDirection) return turningNib(style)
  aspect = Math.max(0.05, aspect)
  const matrix = new paper.Matrix().rotate(angle).scale(1, aspect)
  const { a, b, c, d } = matrix
  return {
    inverse: matrix.inverted(),
    aspect,
    angle,
    position: (x, y) => xy(a * x + c * y, b * x + d * y),
  }
}

// Only for an append-only drag. Pressure and taper follow total travel, so
// reuse their flattened centerline but recompute the width along it.
export function createPenPreview({ penMode, points, smoothing = 0.55, size, penStyle }) {
  if (penMode !== 'free' || penStyle.dash !== 'solid') return
  const { cap, join } = penStyle
  const nib = previewNib(penStyle)
  const variable = variableWidth(penStyle)
  if (variable && nib?.inverse) return
  const center = []
  let cursor = 0
  let prefix
  function piece(nodes) {
    const start = 'M' + xy(nodes[0].x, nodes[0].y)
    const segments = appendSegments(nodes, false)
    const path = new paper.Path({ pathData: start + segments, insert: false })
    if (nib?.inverse) path.transform(nib.inverse)
    return {
      spine: (prefix?.spine ?? start) + segments,
      pts: flatten(path, size / 2, variable ? undefined : prefix?.previous),
    }
  }
  return () => {
    const settled = overlapStart(points, points.length - 1, smoothing)
    const freeze = settled - cursor >= 32
    if (!prefix && !freeze) return
    if (!paper.project) paper.setup([1200, 900])
    const start = overlapStart(points, cursor, smoothing)
    let nodes = penNodes(points.slice(start), smoothing).slice(cursor - start)
    if (freeze) {
      const split = settled - cursor
      const { spine, pts } = piece(nodes.slice(0, split + 1))
      if (pts.length < 3) return
      if (variable) {
        for (let i = 0; i < pts.length - 1; i++) center.push(pts[i])
        prefix = { spine }
      } else {
        // Leave the last vertex for the next piece. Its join needs the incoming
        // tangent, so carry one flattened point but never draw it twice.
        const sides = ribbonSides(pts, false, cap, join, !!prefix, true, nib)
        prefix = {
          spine,
          start: prefix?.start ?? pts[0],
          next: prefix?.next ?? pts[1],
          forward: (prefix?.forward ?? '') + sides.forward,
          back: sides.back + (prefix?.back ?? ''),
          previous: pts.at(-2),
        }
      }
      cursor = settled
      nodes = nodes.slice(split)
    }
    const { spine, pts } = piece(nodes)
    if (variable) {
      const dense = adjustWidth(center.concat(pts), points, penStyle, size, false, length)
      const d = penStyle.skips
        ? inkRibbon(dense, false, cap, join, nib)
        : ribbon(dense, false, cap, join, null, nib)
      return { spine, d }
    }
    if (pts.length >= 3) return { spine, d: ribbon(pts, false, cap, join, prefix, nib) }
  }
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

// Measure in document pixels, independent of event frequency. Vary the
// phase by stroke origin so adjacent ruled lines don't repeat each other.
function inkFlow(origin, distance, { wobble, skips, dash }, size) {
  const phase = origin.x * 1.71 + origin.y * 2.39
  const spacing = (46 + Math.min(size, 40) * 2) / skips
  const wave = (t, p) =>
    Math.sin(t * 0.095 + p) + 0.42 * Math.sin(t * 0.24 - p) + 0.13 * Math.sin(t * 0.51 + p)
  return (point, offset) => {
    const edge = Math.min(offset, distance - offset)
    if (wobble) {
      const amplitude = wobble * clamp(edge / 12) * Math.min(3, 1.3 + size * 0.16)
      point.x += amplitude * wave(offset, phase)
      point.y += amplitude * wave(offset, phase * 1.3 + 2)
    }
    // Taper to dry paper at unequal intervals. Explicit dashes and dots
    // keep their own spacing. Leave both endpoints fully inked.
    if (!skips || dash !== 'solid' || edge < 5) return
    const index = Math.floor(offset / spacing)
    const center = (index + 0.5 + 0.24 * Math.sin(index * 13.85 + phase)) * spacing
    const radius = 1.4 + skips * (2 + 1.5 * Math.sin(index * 4.1 - phase))
    const fromGap = Math.abs(offset - center) - radius
    point.r *= 1 - clamp(edge / 5 - 1) * clamp(1 - fromGap / 4)
  }
}

// Split at the dry tips, keeping each side of a gap a closed vector
// contour. Start a closed stroke in a gap to avoid adding a seam.
function inkRibbon(points, closed, cap, join, nib) {
  if (closed) points.pop()
  const gap = points.findIndex((p) => !p.r)
  if (gap < 0) return ribbon(points, closed, cap, join, null, nib)
  if (closed) points = points.slice(gap).concat(points.slice(0, gap + 1))
  let start = 0,
    d = ''
  for (let i = 1; i < points.length; i++) {
    if (points[i].r && i < points.length - 1) continue
    if (i - start > 1 || points[start].r || points[i].r)
      d += ribbon(points.slice(start, i + 1), false, cap, join, null, nib)
    start = i
  }
  return d
}

function adjustWidth(points, samples, style, size, closed, measure) {
  const { sensitivity, minimum, taperStart, taperEnd, roughness } = style
  const distance = points.reduce((sum, p, j) => (j ? sum + measure(p, points[j - 1]) : 0), 0)
  const pressure = sensitivity && pressureAt(samples)
  const dense = []
  const flow = style.wobble || style.skips ? inkFlow(points[0], distance, style, size) : null
  const step = Math.max(distance / 4000, roughness || flow ? 1.25 : Math.min(size / 3, 4))
  const taper = Math.min(distance * 0.45, size * 3.5)
  const fade = (d, amount) => 1 - amount * (1 - Math.sin((clamp(d / taper) * Math.PI) / 2))
  let at = 0
  for (let j = 1; j < points.length; j++) {
    const a = points[j - 1],
      b = points[j],
      len = measure(a, b)
    const count = Math.max(Math.ceil(len / step), points.length === 2 && !roughness ? 12 : 1)
    for (let k = j === 1 ? 0 : 1; k <= count; k++) {
      const t = k / count
      const offset = at + len * t
      const width = sensitivity ? 1 + sensitivity * (pressure(offset / distance) * 2 - 1) : 1
      const ends = closed ? 1 : fade(offset, taperStart) * fade(distance - offset, taperEnd)
      const noise = roughness ? Math.sin(dense.length * 347.13) * Math.cos(dense.length * 14.89) : 0
      const point = {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        r: a.r * Math.max(minimum, width * ends * (1 + noise * 0.35 * roughness)),
      }
      flow?.(point, offset)
      dense.push(point)
    }
    at += len
  }
  return dense
}

function flatten(path, r, previous) {
  if (path.segments.length > 1) path.flatten(0.12)
  const pts = previous ? [previous] : []
  for (const { point } of path.segments) {
    if (!pts.length || length(pts.at(-1), point) > 0.001) pts.push({ x: point.x, y: point.y, r })
  }
  return pts
}

// Reconstruct a portable painted outline from the exact editable centerline.
// Compute offsets in nib space and measure travel in drawing coordinates.
export function penOutline({ spine, points, size, penStyle: style }) {
  if (!spine || !(size > 0)) return ''
  if (!paper.project) paper.setup([1200, 900])
  const path = new paper.Path({ pathData: spine, insert: false })
  if (!path.firstSegment) return ''
  const r = size / 2
  const { cap, join, dash } = lineStyle(style, size)
  let nib
  let measure = length
  const turning = style.aspect < 1 && style.followDirection ? turningNib(style) : null
  if (style.aspect < 1 && !turning) {
    const aspect = Math.max(0.05, style.aspect)
    nib = new paper.Matrix().rotate(style.nibAngle).scale(1, aspect)
    path.transform(nib.inverted())
    measure = (a, b) => Math.hypot(b.x - a.x, (b.y - a.y) * aspect)
  }
  const closed = path.closed
  const pts = flatten(path, r)
  if (closed && pts.length > 1 && length(pts[0], pts.at(-1)) < 0.001) pts.pop()
  if (!pts.length) return ellipse(path.bounds.x, path.bounds.y, r, r)
  let d
  if (pts.length === 1) {
    const { x, y } = pts[0]
    if (turning)
      nib = new paper.Matrix()
        .translate(x, y)
        .rotate(turning.angle)
        .scale(1, turning.aspect)
        .translate(-x, -y)
    d =
      cap === 'round'
        ? ellipse(x, y, r, r)
        : 'M' + xy(x - r, y - r) + 'h' + size + 'v' + size + 'h-' + size + 'Z'
  } else {
    if (closed) pts.push({ ...pts[0] })
    const outlinePoints = variableWidth(style)
      ? adjustWidth(pts, points, style, size, closed, measure)
      : pts
    if (dash) d = dashed(outlinePoints, dash, cap, join, measure, turning)
    else if (style.skips) d = inkRibbon(outlinePoints, closed, cap, join, turning)
    else {
      if (closed) outlinePoints.pop()
      d = ribbon(outlinePoints, closed, cap, join, null, turning)
    }
  }
  if (nib) {
    const outline = new paper.CompoundPath({ pathData: d, insert: false })
    outline.transform(nib)
    return outline.pathData
  }
  return d
}
