import test from 'node:test'
import assert from 'node:assert/strict'
import { createSolidSnap, solidGuides } from '../src/solid/alignment.js'
import { createScene, addSolid, transformSolids, withDescendants } from '../src/solid/scene.js'
import { renderSolid, projectPoint, screenDelta } from '../src/solid/render.js'

const rect = (left, top, w = 60, h = 50) => ({ left, top, right: left + w, bottom: top + h })

test('center and edge guides use screen pixels and never match off-stage objects or the selection itself', () => {
  const moving = new Set(['a'])
  const boxes = { a: rect(100, 100), hidden: rect(100, -100), b: rect(202, 103, 50, 50) }
  const markup = solidGuides(boxes, moving, 1)
  assert.match(markup, /data-solid-guide="y" data-anchor="center"/)
  assert.doesNotMatch(markup, /data-solid-guide="x"/)
  assert.equal(solidGuides(boxes, moving, 0.5), '')
  boxes.b = rect(162, 220)
  assert.match(solidGuides(boxes, moving, 1), /data-solid-guide="x" data-anchor="edge"/)
  boxes.b = rect(130, 220)
  assert.equal(solidGuides(boxes, moving, 1), '')
})

test('a moving joint chain uses a single group envelope and its children cannot be guides', () => {
  const moving = withDescendants(
    {
      joints: [
        { parent: 'a', child: 'b' },
        { parent: 'b', child: 'c' },
      ],
    },
    ['a'],
  )
  const boxes = { a: rect(50, 80), b: rect(100, 80), c: rect(150, 80) }
  assert.equal(solidGuides(boxes, moving, 1), '')
  const markup = solidGuides({ ...boxes, d: rect(210, 240), e: rect(210, 350) }, moving, 1)
  assert.match(markup, /M210 73L210 407/)
  assert.equal((markup.match(/data-solid-guide/g) ?? []).length, 1)
})

test('drag snapping aligns touching edges and centers without accumulating movement', () => {
  const scene = createScene()
  Object.assign(scene.view, { yaw: 0, pitch: 0, perspective: 0 })
  addSolid(scene, 'box', [0, 0, 0])
  const item = addSolid(scene, 'box', [150, 25, 0])
  const { bounds } = renderSolid(scene, 'lines')
  const adjust = createSolidSnap(scene, bounds, new Set([item.id]), 0)
  assert.deepEqual(adjust(-51, 28, 1), [-54, 25])
  assert.deepEqual(adjust(-51, 28, 0.5), [-51, 28])
  assert.deepEqual(adjust(-150, 90, 1), [-150, 90])
  assert.deepEqual(adjust(-51, 28, 1), [-54, 25])
  assert.deepEqual(item.position, [150, 25, 0])
})

test('snapping a rotated shape under perspective preserves depth and produces the indicated alignment', () => {
  const scene = createScene()
  Object.assign(scene.view, { yaw: 32, pitch: 27, zoom: 1.4, perspective: 0.95 })
  const item = addSolid(scene, 'box', [120, 0, 130])
  item.rotation = [43, -25, 3]
  item.size = [80, 90, 170]
  const depth = projectPoint(item.position, scene.view)[2]
  const mid = (b) => (b.top + b.bottom) / 2
  // Start exactly aligned, then drag away and approach from the opposite side.
  const initial = renderSolid(scene, 'lines').bounds[item.id]
  const ref = rect(initial.left - 60, mid(initial) - 25)
  transformSolids(scene, [item.id], { move: screenDelta(95, 68, scene.view, depth) })
  const snap = createSolidSnap(scene, { ref }, new Set([item.id]), depth)
  const [sx, sy] = snap(-92, -70, 1)
  transformSolids(scene, [item.id], { move: screenDelta(sx, sy, scene.view, depth) })
  const after = renderSolid(scene, 'lines').bounds[item.id]
  assert.ok(Math.abs(ref.right - after.left) < 0.001)
  assert.ok(Math.abs(mid(ref) - mid(after)) < 0.001)
  assert.ok(Math.abs(projectPoint(item.position, scene.view)[2] - depth) < 1e-7)
})
