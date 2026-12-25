import { createRig, presets, skeleton } from '../figure/rig.js'
import { listPoses } from '../figure/library.js'
import { addSolid, groupSolids, maxItems } from './scene.js'

export function figureChoices() {
  const choices = presets.map(({ id, name }) => ({ name, rig: createRig(id) }))
  try {
    for (const { name, rig } of listPoses()) choices.push({ name: '내 포즈 · ' + name, rig })
  } catch {
    // Keep the built-in poses available when browser storage is blocked.
  }
  return choices
}

// Use the unprojected pose so props and the figure share a single camera.
// The figure is one group until ungrouped, then each limb has its own pivot.
export function addMannequin(scene, rig) {
  const p = skeleton(rig)
  const scale = 0.73
  for (const [key, [x, y, z]] of Object.entries(p)) p[key] = [x * scale, -y * scale, z * scale]
  const body = { items: [], joints: [] }
  function link(parent, item, pivot) {
    if (parent) body.joints.push({ parent: parent.id, child: item.id, pivot: [...pivot] })
    return item
  }
  function segment(parent, start, end, width, depth = width) {
    const a = p[start],
      b = p[end]
    const [x, y, z] = b.map((v, i) => v - a[i])
    const center = a.map((v, i) => (v + b[i]) / 2)
    const item = addSolid(body, 'capsule', center)
    // Aim the capsule's local Y axis along the bone.
    const rad = Math.PI / 180
    item.rotation = [Math.atan2(z, Math.hypot(x, y)) / rad, 0, Math.atan2(-x, y) / rad]
    const diameter = width * scale * rig.build
    item.size = [diameter, Math.hypot(x, y, z) + Math.min(22, diameter * 0.7), depth * scale * rig.build]
    return link(parent, item, a)
  }
  const hips = addSolid(body, 'sphere', p.pelvis)
  hips.size = [94 * rig.hipWidth, 65, 72].map((n) => n * scale * rig.build)
  const chest = segment(hips, 'pelvis', 'neck', 108 * rig.shoulderWidth, 72)
  segment(chest, 'neck', 'head', 32)
  const head = link(chest, addSolid(body, 'sphere', p.head), p.neck)
  head.size = [0.8, 1, 0.9].map((n) => (n * scale * 470) / rig.heads)
  head.rotation = [rig.headPitch, rig.headYaw, -rig.tilt]
  for (const side of ['left', 'right']) {
    const upper = segment(chest, side + 'Shoulder', side + 'Elbow', 31)
    const lower = segment(upper, side + 'Elbow', side + 'Wrist', 25)
    segment(lower, side + 'Wrist', side + 'Hand', 22, 17)
    const thigh = segment(hips, side + 'Hip', side + 'Knee', 44)
    const shin = segment(thigh, side + 'Knee', side + 'Ankle', 32)
    segment(shin, side + 'Ankle', side + 'Toe', 28, 23)
  }
  if (scene.items.length + body.items.length > maxItems)
    throw new Error('인체 모형을 추가하려면 도형 16개가 들어갈 공간이 필요해요.')
  const ids = body.items.map(({ id }) => id)
  const names = [
    '골반',
    '몸통',
    '목',
    '머리',
    ...['왼쪽', '오른쪽'].flatMap((side) =>
      ['위팔', '아래팔', '손', '허벅지', '종아리', '발'].map((part) => side + ' ' + part),
    ),
  ]
  body.items.forEach((item, i) => (item.part = names[i]))
  groupSolids(body, ids)
  scene.items.push(...body.items)
  scene.joints.push(...body.joints)
  return ids
}
