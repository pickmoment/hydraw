import { joints, presets } from './rig.js'

const prefix = 'hydraw-figure-pose-'
export const limits = {
  yaw: [-180, 180],
  pitch: [-70, 70],
  heads: [4, 9],
  build: [0.7, 1.4],
  shoulderWidth: [0.8, 1.25],
  hipWidth: [0.8, 1.3],
  lean: [-35, 55],
  tilt: [-30, 30],
  twist: [-65, 65],
  headYaw: [-80, 80],
  headPitch: [-50, 50],
  bend: [-180, 180],
  foot: [-45, 45],
  depth: [-100, 100],
}
export const handShapes = { normal: '기본', palm: '펴기', fist: '주먹', grip: '쥐기' }

function within(value, key) {
  const [min, max] = limits[key]
  return Number.isFinite(value) && value >= min && value <= max
}
const vector = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)

function validPose({ version, created, name, mode, rig }) {
  if (
    version !== 1 ||
    !Number.isFinite(created) ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 40 ||
    !['skeleton', 'volume', 'outline'].includes(mode) ||
    !presets.some((p) => p.id === rig?.preset)
  )
    return false
  for (const key of [
    'yaw',
    'pitch',
    'heads',
    'build',
    'shoulderWidth',
    'hipWidth',
    'lean',
    'tilt',
    'twist',
    'headYaw',
    'headPitch',
  ])
    if (!within(rig[key], key)) return false
  if (!rig.hints || typeof rig.hints !== 'object') return false
  return joints.every((key) => {
    const v = rig.targets?.[key],
      hint = rig.hints[key]
    if (
      !vector(v) ||
      Math.hypot(...v) < 0.09999 ||
      Math.hypot(...v) > 1.00001 ||
      !within(rig.bends?.[key], 'bend')
    )
      return false
    if (hint !== undefined && (!vector(hint) || Math.abs(Math.hypot(...hint) - 1) > 1e-5)) return false
    if (key.endsWith('Wrist'))
      return typeof rig.hands?.[key] === 'string' && Object.hasOwn(handShapes, rig.hands[key])
    return within(rig.feet?.[key], 'foot') && typeof rig.pinned?.[key] === 'boolean'
  })
}

export function listPoses() {
  const poses = []
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(prefix)) continue
    try {
      const data = JSON.parse(localStorage.getItem(key))
      if (validPose(data)) poses.push({ ...data, key })
    } catch {
      // A damaged entry should not hide the rest of the library.
    }
  }
  return poses.sort((a, b) => b.created - a.created)
}

export function savePose(name, rig, mode) {
  const data = { version: 1, created: Date.now(), name: name.trim(), rig, mode }
  if (!validPose(data)) throw new Error('Invalid pose')
  const key = prefix + crypto.randomUUID()
  localStorage.setItem(key, JSON.stringify(data))
  return key
}

export function deletePose(key) {
  if (key.startsWith(prefix)) localStorage.removeItem(key)
}
