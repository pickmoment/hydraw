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
