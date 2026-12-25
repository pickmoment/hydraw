import { clamp } from '../geometry/common.js'

// Targets are offsets from the shoulder or hip, in fractions of the limb's reach.
// In body space +x is the figure's left, +y points down, +z points forward.
const arm = [0.23, 0.96, 0.08]
const leg = [0.065, 0.997, 0]
const raised = [0.42, -0.9, 0.08]
const mirror = ([x, y, z]) => [-x, y, z]
const legs = [leg, mirror(leg)]
const poses = {
  standing: { name: '기본 자세', targets: [arm, mirror(arm), ...legs] },
  waving: {
    name: '손 흔들기',
    targets: [[0.6, -0.51, 0.17], mirror(arm), [0.21, 0.97, 0.06], mirror(leg)],
  },
  running: {
    name: '달리기',
    yaw: -60,
    lean: 21,
    offset: 28,
    targets: [
      [0.04, 0.59, -0.59],
      [0.08, 0.05, 0.72],
      [0, 0.74, 0.53],
      [0, 0.34, -0.74],
    ],
  },
  seated: {
    name: '앉기',
    yaw: 40,
    pitch: 7,
    offset: 50,
    targets: [
      [-0.08, 0.74, 0.46],
      [0.08, 0.74, 0.46],
      [0.05, 0.5, 0.5],
      [-0.05, 0.5, 0.5],
    ],
  },
  stretch: { name: '기지개', offset: 40, targets: [raised, mirror(raised), ...legs] },
  walking: {
    name: '걷기',
    yaw: -54,
    lean: 5,
    targets: [
      [0.12, 0.89, -0.42],
      [-0.08, 0.81, 0.45],
      [0, 0.91, 0.4],
      [0, 0.88, -0.43],
    ],
  },
}
export const joints = ['leftWrist', 'rightWrist', 'leftAnkle', 'rightAnkle']
export const presets = Object.entries(poses).map(([id, { name }]) => ({ id, name }))

export function createRig(id = 'standing') {
  const preset = presets.some((p) => p.id === id) ? id : 'standing'
  const pose = poses[preset]
  return {
    preset,
    yaw: pose.yaw ?? 0,
    pitch: pose.pitch ?? 0,
    heads: 7,
    build: 1,
    shoulderWidth: 1,
    hipWidth: 1,
    lean: pose.lean ?? 0,
    tilt: 0,
    twist: 0,
    headYaw: 0,
    headPitch: 0,
    targets: Object.fromEntries(joints.map((key, i) => [key, [...pose.targets[i]]])),
    hints: {},
    bends: Object.fromEntries(joints.map((key) => [key, 0])),
    hands: { leftWrist: 'normal', rightWrist: 'normal' },
    feet: { leftAnkle: 0, rightAnkle: 0 },
    pinned: { leftAnkle: false, rightAnkle: false },
  }
}

const rad = Math.PI / 180
const add = (a, b) => a.map((v, i) => v + b[i])
const mul = (a, t) => a.map((v) => v * t)
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0)
const unit = (v) => mul(v, 1 / Math.hypot(...v))
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a]
const roll = ([x, y, z], angle) => {
  const s = Math.sin(angle * rad),
    c = Math.cos(angle * rad)
  return [x * c - y * s, x * s + y * c, z]
}
const yaw = ([x, y, z], angle) => {
  const s = Math.sin(angle * rad),
    c = Math.cos(angle * rad)
  return [x * c + z * s, y, z * c - x * s]
}
const pitch = ([x, y, z], angle) => {
  const s = Math.sin(angle * rad),
    c = Math.cos(angle * rad)
  return [x, y * c + z * s, z * c - y * s]
}
const view = (rig, v) => pitch(yaw(v, rig.yaw), rig.pitch)
const world = (rig, v) => yaw(pitch(v, -rig.pitch), -rig.yaw)
const torso = (rig, v) => roll(pitch(yaw(v, rig.twist), rig.lean), rig.tilt)
const local = (rig, v) => yaw(pitch(roll(v, -rig.tilt), -rig.lean), -rig.twist)
// Preset arm offsets already include the original forward lean.
const armVector = (rig, v) => torso(rig, pitch(v, -(poses[rig.preset].lean ?? 0)))
const toView = (rig, key, v) => view(rig, key.endsWith('Wrist') ? armVector(rig, v) : v)

function perpendicular(axis, pole) {
  const normal = add(pole, mul(axis, -dot(axis, pole)))
  if (Math.hypot(...normal) > 1e-6) return unit(normal)
  return unit(cross(axis, Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]))
}

function bendDirection(rig, key) {
  const sign = key.startsWith('left') ? 1 : -1
  const pole = key.endsWith('Wrist') ? [sign * 0.52, 0.86, -0.8] : [sign * 0.08, 0, 1]
  return perpendicular(unit(rig.targets[key]), rig.hints[key] ?? pole)
}

// Rotate the previous bend plane along the shortest arc between target axes.
// The hint survives full extension, where the actual bend radius vanishes.
function retarget(rig, key, v) {
  const from = unit(rig.targets[key]),
    to = unit(v)
  const hint = bendDirection(rig, key)
  const denom = 1 + dot(from, to)
  const next = denom < 1e-6 ? hint : add(hint, mul(add(from, to), -dot(hint, to) / denom))
  rig.hints[key] = perpendicular(to, next)
  rig.targets[key] = v
}

// Equal-length links put the middle joint on a circle perpendicular to the
// target. Project a preferred bend direction into that plane to pick a point.
function bend(rig, key) {
  const v = rig.targets[key]
  const axis = unit(v)
  const hint = bendDirection(rig, key)
  const angle = rig.bends[key] * rad
  const normal = add(mul(hint, Math.cos(angle)), mul(cross(axis, hint), Math.sin(angle)))
  return add(mul(v, 0.5), mul(normal, 0.5 * Math.sqrt(Math.max(0, 1 - dot(v, v)))))
}

const bodyLength = (rig) => 470 - 470 / rig.heads
const hipPoint = (rig, sign) => [sign * 32 * rig.build * rig.hipWidth, 235 - bodyLength(rig) * 0.575, 0]

// Keep pinned ankles fixed in body space. Reject an unreachable resize atomically.
export function resizeRig(rig, key, value) {
  const next = { ...rig, [key]: value }
  const changes = []
  for (const joint of ['leftAnkle', 'rightAnkle']) {
    if (!rig.pinned[joint]) continue
    const sign = joint === 'leftAnkle' ? 1 : -1
    const ankle = add(hipPoint(rig, sign), mul(rig.targets[joint], bodyLength(rig) * 0.52))
    const v = mul(add(ankle, mul(hipPoint(next, sign), -1)), 1 / (bodyLength(next) * 0.52))
    if (Math.hypot(...v) > 1 + 1e-8 || Math.hypot(...v) < 0.1 - 1e-8) return false
    changes.push([joint, v])
  }
  rig[key] = value
  for (const [joint, v] of changes) retarget(rig, joint, v)
  return true
}

export function skeleton(rig) {
  const radius = 235 / rig.heads
  const body = bodyLength(rig)
  const hip = 235 - body * 0.575
  const upper = (x, y, z = 0) => add([0, hip, 0], torso(rig, [x, y - hip, z]))
  const head = upper(0, -235 + radius)
  const skull = (v) => add(head, torso(rig, yaw(pitch(v, rig.headPitch), rig.headYaw)))
  const p = {
    head,
    crown: skull([0, -radius, 0]),
    chin: skull([0, radius, 0]),
    nose: skull([0, 0, radius]),
    neck: upper(0, hip - body * 0.395),
    chest: upper(0, hip - body * 0.265),
    pelvis: [0, hip, 0],
  }
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? 1 : -1
    const handKey = side + 'Wrist'
    const wrist = armVector(rig, rig.targets[handKey])
    const lift = Math.max(0, -rig.targets[handKey][1])
    const shoulder = upper(
      sign * (56 - 7 * lift) * rig.build * rig.shoulderWidth,
      hip - body * (0.355 + 0.037 * lift),
    )
    const socket = hipPoint(rig, sign)
    const ankle = rig.targets[side + 'Ankle']
    const elbow = armVector(rig, bend(rig, handKey))
    const knee = bend(rig, side + 'Ankle')
    p[side + 'Shoulder'] = shoulder
    p[side + 'Elbow'] = add(shoulder, mul(elbow, body * 0.41))
    p[side + 'Wrist'] = add(shoulder, mul(wrist, body * 0.41))
    const hand = rig.hands[handKey]
    const forearm = add(wrist, mul(elbow, -1))
    p[side + 'Hand'] = add(
      p[handKey],
      mul(forearm, body * (hand === 'fist' ? 0.095 : hand === 'grip' ? 0.125 : 0.18)),
    )
    if (hand === 'palm' || hand === 'grip') {
      const inward = perpendicular(unit(forearm), torso(rig, [-sign, 0, 0.35]))
      const thumb = add(mul(forearm, body * 0.1), mul(inward, body * (hand === 'palm' ? 0.045 : 0.029)))
      p[side + 'Thumb'] = add(p[handKey], thumb)
    }
    p[side + 'Hip'] = socket
    p[side + 'Knee'] = add(socket, mul(knee, body * 0.52))
    p[side + 'Ankle'] = add(socket, mul(ankle, body * 0.52))
    // Let the foot follow a lifted shin so the toes do not fold into the calf.
    const shin = Math.atan2(knee[2] - ankle[2], ankle[1] - knee[1]) / rad
    const foot = pitch(
      [sign * 0.015, 0.042, 0.101],
      clamp(shin, -20, 92) * 0.84 + rig.feet[side + 'Ankle'],
    )
    p[side + 'Toe'] = add(p[side + 'Ankle'], mul(foot, body))
  }
  return p
}

const focal = 850
const magnification = (z) => focal / (focal - z)
function frame(rig) {
  const points = {}
  const cy = 300 + (poses[rig.preset].offset ?? 0)
  let zoom = 1
  for (const [key, v] of Object.entries(skeleton(rig))) {
    const [x, y, z] = view(rig, v)
    points[key] = [x, y, z]
    const pad = key === 'head' ? 235 / rig.heads : 0
    const scale = magnification(z)
    zoom = Math.min(
      zoom,
      236 / ((Math.abs(x) + pad) * scale),
      (y < 0 ? cy - 24 : 576 - cy) / ((Math.abs(y) + pad) * scale),
    )
  }
  return { points, cy, zoom }
}

export function projectRig(rig, guides = false) {
  const { points, cy, zoom } = frame(rig)
  const projected = {}
  for (const [key, [x, y, z]] of Object.entries(points)) {
    const scale = zoom * magnification(z)
    projected[key] = { x: 260 + x * scale, y: cy + y * scale, z, scale }
  }
  for (const side of ['left', 'right']) projected[side + 'Hand'].shape = rig.hands[side + 'Wrist']
  if (guides) {
    // A drawing reference, using approximate segment masses in 3D before projection.
    let center = add(mul(points.head, 0.08), add(mul(points.chest, 0.3), mul(points.pelvis, 0.22)))
    for (const side of ['left', 'right']) {
      for (const [part, weight] of [
        ['Elbow', 0.04],
        ['Wrist', 0.01],
        ['Hip', 0.05],
        ['Knee', 0.08],
        ['Ankle', 0.02],
      ])
        center = add(center, mul(points[side + part], weight))
    }
    const level = Math.max(
      ...['leftToe', 'rightToe', 'leftAnkle', 'rightAnkle'].map((key) => world(rig, points[key])[1]),
    )
    const [x, , z] = world(rig, center)
    for (const [key, [a, b, c]] of [
      ['balance', center],
      ['ground', view(rig, [x, level, z])],
    ]) {
      const scale = zoom * magnification(c)
      projected[key] = { x: 260 + a * scale, y: cy + b * scale, z: c, scale }
    }
  }
  return projected
}

export function getDepth(rig, key) {
  return joints.includes(key) ? clamp(toView(rig, key, rig.targets[key])[2] * 100, -100, 100) : 0
}

// Intersect the reach sphere with a plane of constant camera depth. Keep
// a small minimum extension so a folded limb still has a defined axis.
function aim(rig, key, x, y, z, distance = Math.hypot(x, y)) {
  const d = Math.hypot(x, y)
  const radius = clamp(distance, Math.sqrt(Math.max(0, 0.01 - z * z)), Math.sqrt(Math.max(0, 1 - z * z)))
  const v = world(rig, d ? [(x / d) * radius, (y / d) * radius, z] : [0, radius, z])
  retarget(rig, key, key.endsWith('Wrist') ? pitch(local(rig, v), poses[rig.preset].lean ?? 0) : v)
}

export function setDepth(rig, key, value) {
  if (!joints.includes(key) || rig.pinned[key] || !Number.isFinite(value)) return
  const [x, y, z] = toView(rig, key, rig.targets[key])
  // Retain the fraction of available reach and the bend direction even
  // when a limb points directly at the camera.
  const depth = clamp(value / 100, -1 + 1e-8, 1 - 1e-8)
  const d = Math.hypot(x, y)
  const fraction = Math.min(1, d / Math.sqrt(Math.max(1e-12, 1 - z * z)))
  aim(rig, key, x, y, depth, fraction * Math.sqrt(1 - depth * depth))
}

function turn(rig, x, y, { points, cy, zoom }) {
  // Intersect the pointer ray with the head sphere. Match the current side
  // of the head so a rear view still allows turning in both directions.
  const ray = unit([(x - 260) / zoom, (y - cy) / zoom, -focal])
  const center = add(points.head, [0, 0, -focal])
  const offset = add(mul(ray, dot(ray, center)), mul(center, -1))
  const sign = dot(add(points.nose, mul(points.head, -1)), ray) > 0 ? 1 : -1
  const height = Math.sqrt(Math.max(0, (235 / rig.heads) ** 2 - dot(offset, offset)))
  const normal = world(rig, unit(add(offset, mul(ray, sign * height))))
  const [dx, dy, dz] = local(rig, normal)
  rig.headYaw = clamp(Math.atan2(dx, dz) / rad, -80, 80)
  rig.headPitch = clamp(Math.asin(clamp(dy, -1, 1)) / rad, -50, 50)
}

export function moveJoint(rig, key, x, y) {
  if (![x, y].every(Number.isFinite)) return
  if (key === 'head' || key === 'nose') return turn(rig, x, y, frame(rig))
  if (!joints.includes(key) || rig.pinned[key]) return
  const root = key.replace('Wrist', 'Shoulder').replace('Ankle', 'Hip')
  const reach = (470 - 470 / rig.heads) * (key.endsWith('Wrist') ? 0.41 : 0.52)
  const dz = getDepth(rig, key) / 100
  // Reproject after the shoulder rises to keep the control under the pointer.
  for (let i = 0; i < 5; i++) {
    const { points, cy, zoom } = frame(rig)
    const [rx, ry] = points[root]
    const scale = zoom * magnification(points[key][2])
    const dx = ((x - 260) / scale - rx) / reach
    const dy = ((y - cy) / scale - ry) / reach
    const before = rig.targets[key][1]
    aim(rig, key, dx, dy, dz)
    if (
      !key.endsWith('Wrist') ||
      Math.abs(Math.min(0, before) - Math.min(0, rig.targets[key][1])) < 1e-6
    )
      break
  }
}
