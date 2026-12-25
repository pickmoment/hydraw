import test from 'node:test'
import assert from 'node:assert/strict'
import { addMannequin, figureChoices } from '../src/solid/figure.js'
import {
  addSolid,
  appendModel,
  createScene,
  maxItems,
  selectionIds,
  transformSolids,
} from '../src/solid/scene.js'
import { solidRuler } from '../src/solid/ruler.js'
import { solidMesh } from '../src/solid/mesh.js'
import { projectPoint } from '../src/solid/project.js'
import { placement } from '../src/shared/dimensions.js'
import { perspectiveGuide, ruledLine } from '../src/input/perspective.js'

test('a pipe straightens continuously inside the same bounds at all thicknesses', () => {
  const item = addSolid(createScene(), 'pipe')
  for (const thickness of [0.1, 0.5, 0.9]) {
    let previous = Infinity
    for (const taper of [0, 0.4, 0.99, 1]) {
      const { vertices } = solidMesh({ ...item, thickness, taper })
      for (const [axis, size] of item.size.entries()) {
        const values = vertices.map((p) => p[axis])
        assert.ok(Math.abs(Math.max(...values) - Math.min(...values) - size) < 1e-6)
      }
      // Measure the outside arc relative to the chord joining its end caps.
      const [ex, ey] = vertices.at(-1)
      const bend = Math.max(...vertices.map(([x, y]) => x + y)) - ex - ey
      assert.ok(bend < previous)
      previous = bend
    }
  }
})

test('posed mannequins share the prop camera, group and keep articulated limbs on reuse', () => {
  const choices = figureChoices()
  assert.ok(choices.length >= 6)
  for (const { rig } of choices) {
    const scene = createScene()
    const prop = addSolid(scene, 'box')
    const ids = addMannequin(scene, rig)
    assert.equal(ids.length, 16)
    assert.deepEqual(selectionIds(scene, ids[0]), ids)
    assert.equal(scene.joints.length, ids.length - 1)
    const arm = scene.items[5]
    const hand = scene.items[7]
    const before = [...hand.position]
    transformSolids(scene, [arm.id], { rotate: [0, 0, 35] })
    assert.notDeepEqual(hand.position, before)
    assert.deepEqual(prop.position, [0, 0, 0])
    assert.equal(appendModel(createScene(), scene).length, ids.length + 1)
  }
})

test('over-capacity mannequin placement leaves the model intact', () => {
  const scene = createScene()
  for (let i = 0; i < maxItems - 5; i++) addSolid(scene, 'box')
  const before = structuredClone(scene)
  assert.throws(() => addMannequin(scene, figureChoices()[0].rig))
  assert.deepEqual(scene, before)
})

test('ruler follows projected edges even outside the canvas and in tilted head-on views', () => {
  const doc = { width: 750, height: 1320 }
  const size = { width: 600, height: 500 }
  const { x, y, scale } = placement(size, doc)
  for (const [yaw, pitch, n] of [
    [0, 0, 1],
    [0, 25, 2],
    [33, 0, 2],
    [-42, -22, 3],
    [90, 22, 2],
  ]) {
    const view = { yaw, pitch, zoom: 1.6, perspective: 0.45 }
    const perspective = solidRuler(view, size, doc)
    assert.equal(perspective.length, n)
    const state = { doc, perspective, sketching: true, dividerMode: 'line' }
    assert.doesNotMatch(perspectiveGuide(state, 1), /Infinity|NaN/)
    const point = (world) => {
      const [px, py] = projectPoint(world, view)
      return { x: x + px * scale, y: y + py * scale }
    }
    const from = [-51, 65, -30]
    for (let axis = 0; axis < 3; axis++) {
      const end = point(from.map((v, i) => (i === axis ? v + 115 : v)))
      const snapped = ruledLine(state, point(from), end, false)
      assert.ok(Math.hypot(end.x - snapped.x, end.y - snapped.y) < 1e-6)
    }
  }
})
