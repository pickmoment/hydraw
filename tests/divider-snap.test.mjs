import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { alignEndpoints, nearestDivider, snapPoint } from '../src/geometry/divider-snap.js'
import { editablePath } from '../src/geometry/curves.js'
import { sketches } from '../src/artwork/sketches.js'
paper.setup([1200, 900])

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
  for (const t of sketches)
    assert.equal(alignEndpoints(t.dividers, t.dividers.keys(), 9).changed, 0, t.name)
})
