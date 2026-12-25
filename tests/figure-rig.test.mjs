import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createRig,
  presets,
  projectRig,
  moveJoint,
  getDepth,
  setDepth,
  resizeRig,
} from '../src/figure/rig.js'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + ' ≠ ' + b)

test('pose presets stay within the stage at extreme views and proportions', () => {
  for (const { id } of presets) {
    const rig = createRig(id)

    for (const yaw of [-180, -90, 0, 90, 180]) {
      for (const pitch of [-70, 0, 70]) {
        for (const heads of [4, 9]) {
          const p = projectRig({ ...rig, yaw, pitch, heads, build: 1.4 })
          for (const { x, y, z, scale } of Object.values(p)) {
            assert.ok(x >= 23 && x <= 497 && y >= 23 && y <= 577, id)
            assert.ok(Number.isFinite(z) && scale > 0)
          }
        }
      }
    }
  }
})

test('camera rotation foreshortens the far side and preserves body-space targets', () => {
  const rig = createRig()
  const copy = structuredClone(rig.targets)
  const front = projectRig(rig)
  near(front.chin.y - front.crown.y, 470 / 7)
  near(front.leftShoulder.scale, front.rightShoulder.scale)
  rig.yaw = 55
  const turned = projectRig(rig)
  assert.ok(turned.leftShoulder.scale < turned.rightShoulder.scale)
  assert.ok(turned.leftShoulder.z < turned.rightShoulder.z)
  assert.deepEqual(rig.targets, copy)
})

test('dragging in a rotated view reaches the pointer at fixed depth and preserves bone lengths', () => {
  const rig = createRig()
  rig.yaw = 25
  rig.pitch = 12
  const distance = (a, b) =>
    Math.hypot(
      (a.x - 260) / a.scale - (b.x - 260) / b.scale,
      (a.y - 300) / a.scale - (b.y - 300) / b.scale,
      a.z - b.z,
    )
  for (const [root, mid, key] of [
    ['leftShoulder', 'leftElbow', 'leftWrist'],
    ['rightHip', 'rightKnee', 'rightAnkle'],
  ]) {
    const start = projectRig(rig)
    const depth = getDepth(rig, key)
    const x = start[root].x + 44,
      y = start[root].y + 90
    for (const [tx, ty] of [
      [x, y],
      [-500, 1200],
    ]) {
      moveJoint(rig, key, tx, ty)
      const points = projectRig(rig)
      if (tx === x) {
        near(points[key].x, x)
        near(points[key].y, y)
      }
      near(distance(points[root], points[mid]), distance(start[root], start[mid]))
      near(distance(points[mid], points[key]), distance(start[mid], start[key]))
      near(getDepth(rig, key), depth)
    }
  }
})

test('lifting a wrist raises its shoulder and the rear foot clears the shin in a run', () => {
  const rig = createRig()
  const before = projectRig(rig)
  moveJoint(rig, 'leftWrist', 365, 94)
  const after = projectRig(rig)
  assert.ok(after.leftShoulder.y < before.leftShoulder.y)
  assert.ok(Math.abs(after.leftWrist.y - 94) < 0.01)
  assert.deepEqual(before.rightShoulder, after.rightShoulder)
  const running = projectRig(createRig('running'))
  assert.ok(running.rightToe.y > running.rightAnkle.y + 20)
})

test('camera depth works at either slider limit', () => {
  const rig = createRig('running')
  for (const key of Object.keys(rig.targets)) {
    for (const value of [-100, 0, 100, 42]) {
      setDepth(rig, key, value)
      near(getDepth(rig, key), value)
    }
  }
})

test('turning the head follows the nose target without moving the body', () => {
  const rig = createRig()
  const { head, pelvis } = projectRig(rig)
  moveJoint(rig, 'head', head.x + 15, head.y + 6)
  const p = projectRig(rig)
  near(p.nose.x, head.x + 15)
  near(p.nose.y, head.y + 6)
  assert.deepEqual(p.pelvis, pelvis)
  assert.deepEqual(p.head, head)
})

test('elbows and knees stay continuous across the old bend pole and after extension', () => {
  for (const [key, mid, depth, x, y] of [
    ['leftWrist', 'leftElbow', -40, 350.3085, 236.3165],
    ['leftAnkle', 'leftKnee', 60, 307.8533, 303.9397],
  ]) {
    const rig = createRig()
    setDepth(rig, key, depth)
    moveJoint(rig, key, x, y)
    const start = projectRig(rig)[mid]
    moveJoint(rig, key, x + 3, y)
    const p = projectRig(rig)
    assert.ok(Math.hypot(p[mid].x - start.x, p[mid].y - start.y) < 3)
    near(p[key].x, x + 3)
    near(getDepth(rig, key), depth)
    rig.bends[key] = 95
    const turned = projectRig(rig)
    assert.notDeepEqual(p[mid], turned[mid])
    assert.deepEqual(turned[key], p[key])
    setDepth(rig, key, 100)
    setDepth(rig, key, depth)
    near(projectRig(rig)[mid].x, turned[mid].x)
    near(projectRig(rig)[mid].y, turned[mid].y)
  }
})

test('torso and shoulder adjustments keep the pelvis fixed and invert head and wrist controls', () => {
  const rig = createRig()
  const base = projectRig(rig)
  rig.shoulderWidth = 1.2
  near(projectRig(rig).leftShoulder.x - 260, 56 * 1.2)
  Object.assign(rig, { twist: 24, tilt: 12, lean: 15 })
  const p = projectRig(rig)
  assert.deepEqual(p.leftHip, base.leftHip)
  assert.deepEqual(p.rightToe, base.rightToe)
  assert.notEqual(p.leftShoulder.z, p.rightShoulder.z)
  assert.notEqual(p.leftShoulder.y, p.rightShoulder.y)
  const depth = getDepth(rig, 'rightWrist')
  moveJoint(rig, 'rightWrist', p.rightWrist.x + 4, p.rightWrist.y - 10)
  near(projectRig(rig).rightWrist.x, p.rightWrist.x + 4)
  near(getDepth(rig, 'rightWrist'), depth)
  moveJoint(rig, 'head', p.nose.x + 2, p.nose.y - 3)
  near(projectRig(rig).nose.x, p.nose.x + 2)
  near(projectRig(rig).nose.y, p.nose.y - 3)
})

test('pinning an ankle holds its position and rejects unreachable proportions', () => {
  const rig = createRig()
  const base = projectRig(rig)
  rig.pinned.leftAnkle = true
  moveJoint(rig, 'leftAnkle', 100, 200)
  setDepth(rig, 'leftAnkle', 35)
  assert.deepEqual(projectRig(rig).leftAnkle, base.leftAnkle)
  const copy = structuredClone(rig)
  assert.equal(resizeRig(rig, 'hipWidth', 0.8), false)
  assert.deepEqual(rig, copy)
  assert.ok(resizeRig(rig, 'hipWidth', 1.2))
  near(projectRig(rig).leftAnkle.x, base.leftAnkle.x)
  near(projectRig(rig).leftAnkle.y, base.leftAnkle.y)
  assert.notEqual(projectRig(rig).rightAnkle.x, base.rightAnkle.x)
  const before = projectRig(rig)
  rig.feet.leftAnkle = 30
  assert.notDeepEqual(projectRig(rig).leftToe, before.leftToe)
  assert.deepEqual(projectRig(rig).leftAnkle, before.leftAnkle)
})
