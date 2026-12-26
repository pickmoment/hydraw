import assert from 'node:assert/strict'
import test from 'node:test'
import paper from 'paper'
import { createRig, presets, projectRig } from '../src/figure/rig.js'
import { figurePaths, figurePreview } from '../src/figure/render.js'

const parse = (d) => {
  assert.doesNotMatch(d, /NaN|Infinity|undefined/)
  const item = new paper.CompoundPath({ pathData: d, insert: false })
  assert.equal(item.children.length, 1)
  return item.firstChild
}

test('each preset produces editable single contours without adding Paper items', () => {
  if (!paper.project) paper.setup([520, 600])
  const count = paper.project.activeLayer.children.length
  for (const { id } of presets) {
    const rig = createRig(id)
    const points = projectRig(rig)
    for (const mode of ['skeleton', 'volume', 'outline']) {
      const paths = figurePaths(points, rig.build, mode).map(parse)
      assert.ok(paths.length)
      assert.ok(paths.every((p) => p.length > 0))
      if (mode === 'outline') {
        assert.ok(paths.every((p) => p.closed && !p.getCrossings().length))
        assert.equal(paths.filter((p) => p.clockwise).length, 1)
      }
    }
  }
  assert.equal(paper.project.activeLayer.children.length, count)
})

test('an arm crossing the chest occludes the rib cage line and leaves an opening inside the elbow', () => {
  const p = projectRig(createRig())
  const { x, y } = p.chest
  p.leftElbow = { x: x + 110, y, z: 60, scale: 1 }
  p.leftWrist = { x: x + 20, y, z: 60, scale: 1 }
  p.leftHand = { x, y, z: 60, scale: 1 }
  const probe = new paper.Path.Line({ from: [x + 35, y], to: [x + 65, y], insert: false })
  const crossings = () =>
    figurePaths(p, 1, 'volume')
      .map(parse)
      .some((line) => line.intersects(probe))
  assert.equal(crossings(), false)
  p.leftElbow.z = p.leftWrist.z = p.leftHand.z = -60
  assert.equal(crossings(), true)
  const paths = figurePaths(p, 1, 'outline').map(parse)
  assert.ok(paths.some((path) => !path.clockwise && path.contains([x + 55, y - 16])))
})

test('foreshortening and turning the face away yield valid preview and guide lines', () => {
  const rig = createRig()
  const front = projectRig(rig)
  const back = projectRig({ ...rig, yaw: 180 })
  assert.equal(figurePaths(front, 1, 'skeleton').length - figurePaths(back, 1, 'skeleton').length, 2)
  const top = projectRig({ ...rig, pitch: 70, headPitch: 20, build: 1.4 })
  assert.doesNotMatch(figurePreview(top, 1.4), /NaN|Infinity|undefined/)
  assert.ok(
    figurePaths(top, 1.4, 'outline')
      .map(parse)
      .every((p) => p.closed),
  )
})

test('changing face guides reuses the unchanged volume strokes', (t) => {
  const points = projectRig(createRig())
  const front = figurePaths(points)
  const subtract = t.mock.method(paper.PathItem.prototype, 'subtract')

  // Only the guides change. The skull and all occluders keep the same paths.
  points.nose.z = points.head.z - 1
  const back = figurePaths(points)
  assert.equal(back.length, front.length - 2)
  assert.deepEqual(
    back,
    front.filter((d) => back.includes(d)),
  )
  assert.equal(subtract.mock.callCount(), 0)
})

test('outline fitting keeps small openings and prevents self intersections in oblique views', () => {
  for (const [id, yaw, pitch, count] of [
    ['standing', 75, 45, 1],
    ['waving', 45, 45, 2],
    ['waving', 75, 45, 2],
    ['waving', 135, 45, 2],
    ['running', -135, 0, 2],
    ['seated', -75, -45, 3],
    ['seated', 75, -45, 3],
  ]) {
    const paths = figurePaths(projectRig({ ...createRig(id), yaw, pitch }), 1, 'outline').map(parse)
    assert.equal(paths.length, count)
    assert.equal(paths.filter((p) => p.clockwise).length, 1)
    assert.ok(paths.every((p) => p.closed && Math.abs(p.area) > 1 && !p.getCrossings().length))
  }
})

test('hand shapes change the drawing while construction guides stay editor-only', () => {
  const rig = createRig()
  const results = new Set()
  for (const shape of ['normal', 'fist', 'palm', 'grip']) {
    rig.hands.leftWrist = shape
    const points = projectRig(rig, true)
    assert.ok(Number.isFinite(points.balance.y) && points.ground.y > points.balance.y)
    const outline = figurePaths(points, 1, 'outline')
    assert.deepEqual(outline, figurePaths(projectRig(rig), 1, 'outline'))
    assert.ok(outline.length)
    results.add(outline.join(''))
  }
  assert.equal(results.size, 4)
})

test('small holes survive rounding with a deeply bent and twisted torso', () => {
  for (const [id, heads, count] of [
    ['seated', 9, 3],
    ['stretch', 4, 4],
  ]) {
    const rig = {
      ...createRig(id),
      heads,
      build: 0.7,
      yaw: -90,
      tilt: 30,
      lean: 55,
      twist: 65,
      hipWidth: 1.3,
      shoulderWidth: 1.25,
    }
    rig.hands.leftWrist = 'palm'
    rig.hands.rightWrist = 'grip'
    const paths = figurePaths(projectRig(rig), rig.build, 'outline').map(parse)
    assert.equal(paths.length, count)
    assert.ok(paths.every((p) => p.closed && Math.abs(p.area) > 1 && !p.getCrossings().length))
  }
})
