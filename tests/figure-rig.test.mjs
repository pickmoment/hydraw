import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createRig,
  presets,
  projectRig,
  moveJoint,
  getDepth,
  setDepth,
  normalizeRig,
} from '../src/figure/rig.js'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + ' ≠ ' + b)

test('pose presets stay within the stage at extreme views and proportions', () => {
  for (const { id } of presets) {
    const rig = createRig(id)
    assert.deepEqual(normalizeRig(JSON.parse(JSON.stringify(rig))), rig)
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

test('camera depth works at either slider limit and survives a project round trip', () => {
  const rig = createRig('running')
  for (const key of Object.keys(rig.targets)) {
    for (const value of [-100, 0, 100, 42]) {
      setDepth(rig, key, value)
      near(getDepth(rig, key), value)
      assert.deepEqual(normalizeRig(JSON.parse(JSON.stringify(rig))), rig)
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

test('rig import rejects invalid angles and unreachable or malformed targets', () => {
  const rig = createRig()
  for (const bad of [
    null,
    {},
    { ...rig, yaw: NaN },
    { ...rig, pitch: -100 },
    { ...rig, preset: '__proto__' },
  ])
    assert.equal(normalizeRig(bad), null)
  for (const leftWrist of [null, [0, 0], [2, 0, 0], [0, 0, 0], [0, '0', 1]]) {
    assert.equal(normalizeRig({ ...rig, targets: { ...rig.targets, leftWrist } }), null)
  }
})
