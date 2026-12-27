import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { alignEndpoints, nearestDivider, snapPoint } from '../src/geometry/divider-snap.js'
import { editablePath } from '../src/geometry/curves.js'
paper.setup([1200, 900])

test('an unfinished sketch snaps to its own cubic and anchors but leaves the active tip free', () => {
  const s = {
    view: { s: 1 },
    currentLayer: {},
    showDividers: true,
    snapDividers: true,
    curve: {
      divider: true,
      copies: [
        [1, 0, 0, 1, 0, 0],
        [1, 0, 0, 1, 250, 0],
      ],
      nodes: [
        { x: 0, y: 0, outX: 0, outY: 100 },
        { x: 100, y: 0, inX: 100, inY: 100 },
      ],
    },
  }
  const tip = { x: 106, y: 2 }
  assert.equal(snapPoint(s, tip), tip)
  assert.equal(s.dividerSnapPoint, null)
  assert.deepEqual(snapPoint(s, { x: 3, y: 2 }), { x: 0, y: 0 })
  const q = { x: 50, y: 82 }
  assert.ok(Math.abs(snapPoint(s, q).y - 75) < 1e-6)
  assert.ok(Math.abs(snapPoint(s, { x: 300, y: 82 }).y - 75) < 1e-6)
  s.currentLayer.dividers = ['M10 81H90']
  assert.equal(snapPoint(s, q).y, 81)
  delete s.currentLayer.dividers
  s.view.s = 2
  assert.equal(snapPoint(s, q), q)
  s.view.s = 1
  s.snapDividers = false
  assert.equal(snapPoint(s, q), q)
  s.snapDividers = true
  s.curve.divider = false
  assert.equal(snapPoint(s, q), q)
})

test('snap radius is in screen pixels and hidden dividers never attract input', () => {
  const p = { x: 50, y: 8 }
  const s = {
    view: { s: 1 },
    currentLayer: { dividers: ['M0 0L100 0'] },
    snapDividers: true,
    showDividers: true,
  }
  assert.ok(Math.abs(snapPoint(s, p).y) < 1e-6)
  s.view.s = 2
  assert.equal(snapPoint(s, p), p)
  s.view.s = 1
  s.showDividers = false
  assert.equal(snapPoint(s, p), p)
  s.showDividers = true
  s.snapDividers = false
  assert.equal(snapPoint(s, p), p)
  assert.equal(nearestDivider(['M0 0L100 0', 'M0 10L100 10'], { x: 50, y: 1 }, 15).index, 0)
})
test('aligning loose ends preserves handles, untouched paths and the source array', () => {
  const paths = ['M0 0C20 0 30 10 50 10', 'M55 12L150 50', 'M7 1L7 20L20 20Z']
  const { paths: fixed, changed } = alignEndpoints(paths, [0], 9)
  assert.equal(changed, 2)
  assert.equal(paths[0], 'M0 0C20 0 30 10 50 10')
  assert.deepEqual(fixed.slice(1), paths.slice(1))
  const { nodes } = editablePath(fixed[0])[0]
  assert.equal(nodes[0].x, 7)
  assert.equal(nodes[0].outX, 27)
  assert.equal(nodes[1].inX, 35)
  assert.equal(nodes[1].inY, 12)
  assert.equal(alignEndpoints(fixed, [0, 1, 2], 9).changed, 0)
})
test('already joined template contours stay unchanged', () => {
  const paths = ['M10 10H100V100H10Z', 'M10 50H100', 'M40 50V100']
  assert.equal(alignEndpoints(paths, paths.keys(), 9).changed, 0)
})
