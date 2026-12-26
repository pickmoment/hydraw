import paper from 'paper'
import { clamp, ellipse, length, pos, unit, xy } from '../geometry/common.js'

const sides = ['left', 'right']

function mix(a, b, t = 0.5) {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    scale: a.scale + (b.scale - a.scale) * t,
  }
}

// Support lines of the projected balls bound a tapered solid, even when
// its axis points straight at the viewer. Round the corners with quadratics.
const normals = Array.from({ length: 16 }, (_, i) => {
  const angle = (i * Math.PI) / 8
  return { x: Math.cos(angle), y: Math.sin(angle) }
})

function envelope(balls) {
  if (balls.length === 1) {
    const [[p, radius]] = balls
    return ellipse(p.x, p.y, radius * p.scale, radius * p.scale)
  }
  const edges = normals.map(({ x, y }) =>
    Math.max(...balls.map(([p, r]) => p.x * x + p.y * y + r * p.scale)),
  )
  const corners = normals.map(({ x, y }, i) => {
    const prev = normals.at(i - 1)
    const det = prev.x * y - prev.y * x
    return {
      x: (edges.at(i - 1) * y - edges[i] * prev.y) / det,
      y: (edges[i] * prev.x - edges.at(i - 1) * x) / det,
    }
  })
  const middle = (i) => {
    const a = corners.at(i - 1),
      b = corners[i % corners.length]
    return xy((a.x + b.x) / 2, (a.y + b.y) / 2)
  }
  return 'M' + middle(0) + corners.map((p, i) => 'Q' + pos(p) + ' ' + middle(i + 1)).join('') + 'Z'
}

function face({ head, crown, chin, nose }) {
  const r = Math.hypot(length(crown, chin), (crown.z - chin.z) * head.scale) / 2
  const up = unit(head, crown)
  const right = { x: -up.y, y: up.x }
  const along = (axis) => ((nose.x - head.x) * axis.x + (nose.y - head.y) * axis.y) / r
  const at = (x, y) => xy(head.x + r * (x * right.x + y * up.x), head.y + r * (x * right.y + y * up.y))
  const skull = mix(head, crown, 0.24)
  const jaw = mix(head, chin, 0.55)
  const d = envelope([
    [skull, (0.76 * r) / skull.scale],
    [jaw, (0.45 * r) / jaw.scale],
  ])
  const guides = []
  if (nose.z >= head.z && length(crown, chin) > r * 0.5) {
    const yaw = clamp(along(right), -1, 1)
    guides.push('M' + pos(crown) + 'Q' + at(yaw * 1.22, 0.2) + ' ' + pos(chin))
    guides.push('M' + at(-0.72, 0) + 'Q' + at(0, clamp(along(up) - 0.14, -1, 1)) + ' ' + at(0.72, 0))
  }
  return { d, guides }
}

function skeleton(p) {
  const head = face(p)
  const line = (...points) => 'M' + points.map(pos).join('L')
  const paths = [
    head.d,
    ...head.guides,
    line(p.chin, p.neck, p.chest, p.pelvis),
    line(p.leftShoulder, p.rightShoulder),
    line(p.leftHip, p.rightHip),
  ]
  for (const side of sides) {
    paths.push(
      line(p[side + 'Shoulder'], p[side + 'Elbow'], p[side + 'Wrist'], p[side + 'Hand']),
      line(p[side + 'Hip'], p[side + 'Knee'], p[side + 'Ankle'], p[side + 'Toe']),
    )
    for (const joint of ['Shoulder', 'Elbow', 'Wrist', 'Hip', 'Knee', 'Ankle']) {
      paths.push(envelope([[p[side + joint], 3.5]]))
    }
    const hand = p[side + 'Hand']
    if (hand.shape === 'fist') paths.push(envelope([[hand, 9]]))
    if (p[side + 'Thumb']) paths.push(line(mix(p[side + 'Wrist'], hand, 0.35), p[side + 'Thumb']))
  }
  return paths
}

function mannequin(p, build) {
  const parts = []
  const add = (center, ...balls) =>
    parts.push({ ...center, d: envelope(balls), joint: balls.length === 1 })
  const shoulders = mix(p.leftShoulder, p.rightShoulder)
  const waist = mix(p.chest, p.pelvis, 0.68)
  const pair = (center, left, right, t, radius) =>
    [t, -t].map((k) => [
      { ...center, x: center.x + k * (left.x - right.x), y: center.y + k * (left.y - right.y) },
      radius * build,
    ])
  const belt = pair(waist, p.leftHip, p.rightHip, 0.19, 22)
  add(p.neck, [mix(p.chin, p.head, 0.4), 12 * build], [p.neck, 13 * build], [shoulders, 17 * build])
  add(waist, ...belt, [mix(p.chest, waist), 28 * build])
  add(
    p.chest,
    [mix(p.neck, shoulders, 0.42), 13 * build],
    ...pair(shoulders, p.leftShoulder, p.rightShoulder, 0.33, 12),
    ...pair(p.chest, p.leftShoulder, p.rightShoulder, 0.17, 31),
    ...pair(mix(p.chest, waist, 0.52), p.leftHip, p.rightHip, 0.24, 22),
  )
  add(
    p.pelvis,
    ...pair(mix(waist, p.pelvis, 0.44), p.leftHip, p.rightHip, 0.25, 22),
    ...pair(p.pelvis, p.leftHip, p.rightHip, 0.33, 22),
    [p.pelvis, 25 * build],
  )
  for (const side of sides) {
    const point = (name) => p[side + name]
    const shoulder = point('Shoulder'),
      elbow = point('Elbow'),
      wrist = point('Wrist')
    const hip = point('Hip'),
      knee = point('Knee'),
      ankle = point('Ankle')
    function limb(a, b, start, bulge, end, t = 0.3) {
      add(
        mix(a, b),
        [mix(a, b, 0.09), start * build],
        [mix(a, b, t), bulge * build],
        [mix(a, b, 0.94), end * build],
      )
    }
    limb(hip, knee, 21, 22, 14)
    limb(knee, ankle, 13, 16, 8)
    limb(ankle, point('Toe'), 10, 12, 9, 0.58)
    limb(shoulder, elbow, 14, 15, 10)
    limb(elbow, wrist, 10, 12, 6.5)
    const hand = point('Hand')
    if (hand.shape === 'fist') limb(wrist, hand, 7, 12, 12, 0.65)
    else if (hand.shape === 'grip') limb(wrist, hand, 7, 11, 9, 0.55)
    else limb(wrist, hand, 6, 10, 6, 0.42)
    if (point('Thumb')) limb(mix(wrist, hand, 0.22), point('Thumb'), 5, 6, 4)
    for (const [joint, radius] of [
      [shoulder, 17],
      [elbow, 10.5],
      [wrist, 7],
      [knee, 14],
      [ankle, 8.5],
    ]) {
      add(joint, [joint, radius * build])
    }
  }
  parts.push({ ...p.head, ...face(p) })
  return parts.sort((a, b) => a.z - b.z)
}

export function figurePreview(points, build = 1, prefix = 'figure-mannequin') {
  const parts = mannequin(points, build)
  const defs = ['ivory', 'joint']
    .map(
      (name, i) => `<radialGradient id="${prefix}-${name}" cx="28%" cy="24%" r="78%">
    <stop stop-color="${i ? '#ece2d2' : '#fffdf8'}"/>
    <stop offset=".54" stop-color="${i ? '#c8bbaa' : '#eee6db'}"/>
    <stop offset=".9" stop-color="${i ? '#a3978a' : '#c9bbaa'}"/>
    <stop offset="1" stop-color="${i ? '#b9a99b' : '#ded2c3'}"/>
    </radialGradient>`,
    )
    .join('')
  const shapes = parts
    .map(
      ({ d, guides = [], joint }) =>
        `<path d="${d}" fill="url(#${prefix}-${joint ? 'joint' : 'ivory'})"/>` +
        guides.map((path) => `<path d="${path}" fill="none" stroke-opacity=".65"/>`).join(''),
    )
    .join('')
  return `<defs>${defs}</defs><g stroke="#655b59" stroke-width="1.25" stroke-linejoin="round">${shapes}</g>`
}

const detached = { insert: false }
const path = (d) => new paper.Path({ pathData: d, ...detached })
const contours = (item) => item.children || [item]

// Recheck the serialized contour. A tiny hole can collapse or reverse its
// winding during fitting, even when the original union is well formed.
function outlineData(original) {
  // Rounding a near-tangent original can also create a crossing. Try a
  // tighter fit in that case before giving up on the entire silhouette.
  for (const tolerance of [1, 0.5, 0, 0.1]) {
    const candidate = original.clone(detached)
    if (tolerance) {
      candidate.flatten(0.18)
      candidate.simplify(tolerance)
    }
    const d = candidate.getPathData(null, tolerance ? 3 : 6)
    const result = path(d)
    if (
      result.closed &&
      result.clockwise === original.clockwise &&
      Math.abs(result.area) > 1 &&
      !result.getCrossings().length
    )
      return d
  }
  return null
}

// Cut only the strokes behind nearer solids. Tracing the subtraction
// boundaries would duplicate the line at every overlapping joint.
function visibleStrokes(shape, guides, covers) {
  let visible = [shape, ...guides.map(path)]
  for (const cover of covers) {
    if (!visible.length) break
    visible = visible.flatMap((line) => {
      // Skip distant fragments from earlier cuts, but keep tangencies for Paper.
      if (line !== shape && !line.bounds.intersects(cover.bounds, 1e-7)) return line
      return contours(line.subtract(cover.shape, { ...detached, trace: false }))
    })
  }
  return visible.filter((line) => line.length > 0.4).map((line) => line.getPathData(null, 3))
}

// A joint drag usually changes only a few parts. Keep one frame of SVG
// strings, keyed by the part, its guides and the overlapping solids in depth order.
let previousVolume = new Map()

export function figurePaths(points, build = 1, mode = 'volume') {
  if (mode === 'skeleton') return skeleton(points)
  if (!paper.project) paper.setup([1200, 900])
  const parts = mannequin(points, build)
  const shapes = parts.map((part) => path(part.d))
  if (mode === 'outline') {
    const outline = shapes.reduce((a, b) => a.unite(b, detached))
    const paths = contours(outline)
      .filter((p) => Math.abs(p.area) > 1)
      .map(outlineData)
    return paths.includes(null) ? [] : paths
  }
  const solids = shapes.map((shape, i) => ({ shape, bounds: shape.bounds, d: parts[i].d }))
  const next = new Map()
  const result = []
  for (const [i, { shape, bounds, d }] of solids.entries()) {
    const guides = parts[i].guides || []
    const covers = solids.slice(i + 1).filter((cover) => bounds.intersects(cover.bounds))
    const key = [d, ...guides, '', ...covers.map((cover) => cover.d)].join('|')
    const strokes = previousVolume.get(key) ?? visibleStrokes(shape, guides, covers)
    next.set(key, strokes)
    result.push(...strokes)
  }
  previousVolume = next
  return result
}
