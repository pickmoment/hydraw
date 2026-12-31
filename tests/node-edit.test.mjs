import test from 'node:test'
import assert from 'node:assert/strict'
import { nodeEdit, deleteNodes, deletionLimit, insertNode, setNodeType } from '../src/scene/node-edit.js'
import { editablePath, nearestSegment } from '../src/geometry/curves.js'
import paper from 'paper'
import { editSelection } from '../src/scene/selection.js'
import { penDefaults } from '../src/geometry/pen-style.js'
import { refresh } from '../src/scene/source.js'
import { canMergeNodes, mergeNodes, mergeDroppedNode, mergeOverlaps } from '../src/scene/node-merge.js'

test('merging two nodes keeps the outer tangent vectors, holes and selection', () => {
  const item = {
    d: 'M0 0C2 0 8 3 10 5L20 15C23 19 28 10 30 0Z M5 5H8V9Z',
    contourFills: ['red', 'blue'],
  }
  const edit = nodeEdit({}, item)
  const [outer, hole] = edit.contours
  edit.selected.add(outer.nodes[2]).add(outer.nodes[1])
  assert.ok(mergeNodes(edit))
  assert.deepEqual([...edit.selected], [{ x: 15, y: 10, inX: 13, inY: 8, outX: 18, outY: 14 }])
  assert.equal(outer.nodes.length, 3)
  assert.equal(edit.contours[1], hole)
  assert.deepEqual(editablePath(item.d), edit.contours)
  edit.selected.add(outer.nodes[0])
  assert.equal(mergeNodes(edit), false)
})

test('joining open ends closes a loop or connects reversed subpaths without branches', () => {
  const item = { d: 'M0 0V10H20V2' }
  const edit = nodeEdit({}, item)
  const nodes = edit.contours[0].nodes
  edit.selected.add(nodes[0]).add(nodes[2])
  assert.equal(canMergeNodes(edit), false)
  edit.selected.delete(nodes[2])
  edit.selected.add(nodes[3])
  assert.ok(mergeNodes(edit))
  assert.equal(item.d, 'M10 1L0 10L20 10Z')
  const split = nodeEdit({}, { d: 'M10 0C8 4 2 4 0 0 M30 0C28 3 22 3 20 0' })
  split.selected.add(split.contours[0].nodes[0]).add(split.contours[1].nodes[1])
  assert.ok(mergeNodes(split))
  assert.equal(split.item.d, 'M0 0C2 4 13 4 15 0C17 3 28 3 30 0')
})

test('cleanup combines repeated points and open seams while keeping real curves and crossings', () => {
  const edit = nodeEdit(
    {},
    { d: 'M0 0H10H10H10L10 20H0V0 M110 0H100 M110 0H120 M120 0H130 M200 0C210 10 220 10 200 0L230 0' },
  )
  assert.equal(mergeOverlaps(edit), 5)
  assert.equal(
    edit.item.d,
    'M0 0L10 0L10 20L0 20ZM100 0L110 0L120 0L130 0M200 0C210 10 220 10 200 0L230 0',
  )
  assert.equal(mergeOverlaps(edit), 0)
  const crossing = nodeEdit({}, { d: 'M0 0L10 10L0 20L20 20L10 10L20 0' })
  assert.equal(mergeOverlaps(crossing), 0)
})

test('merging on drop uses screen distances and only edits the selected cut', () => {
  const item = { d: 'M1 1H10V20Z', m: [4, 0, 0, 2, 50, 40], cuts: ['M0 0H1H20V20Z', 'M0 0H1H20V20Z'] }
  const edit = nodeEdit({ mode: 'cuts', cutIndex: 1 }, item)
  edit.selected.add(edit.contours[0].nodes[1])
  assert.equal(mergeDroppedNode(edit, 2), false)
  assert.ok(mergeDroppedNode(edit, 1))
  assert.equal(item.d, 'M1 1H10V20Z')
  assert.deepEqual(item.cuts, ['M0 0H1H20V20Z', 'M0 0L20 0L20 20Z'])
})

function nodeState(item, mode = 'nodes') {
  return {
    doc: { layers: [{ id: 'l', visible: true, opacity: 1, items: [item] }] },
    ids: new Set([item.id]),
    mode,
    nodeScaleStep: 5,
    cutIndex: 1,
  }
}

test('whole-node steps use the true curve bounds and preserve hole order, selection and handles', () => {
  const item = {
    id: 'a',
    d: 'M0 0C0 -80 100 -80 100 0L100 60L0 60Z M10 10V20H20V10Z',
    m: [2, 0.4, -1, 1, 30, 70],
    contourFills: ['red', 'red'],
    cuts: ['M5 5H7V7Z'],
  }
  const s = nodeState(item)
  const original = structuredClone(item)
  const edit = nodeEdit(s, item)
  const before = structuredClone(edit.contours)
  const chosen = edit.contours[1].nodes[0]
  edit.selected.add(chosen)
  assert.ok(editSelection(s, 'scaleNodes', 'grow'))
  assert.ok(edit.selected.has(chosen))
  assert.deepEqual({ ...item, d: original.d }, original)
  assert.equal(chosen.x, 8)
  assert.equal(chosen.y, 10.5)
  assert.equal(edit.contours[0].nodes[0].outY, -84)
  assert.equal(edit.contours[0].nodes[0].x, -2.5)
  assert.ok(editSelection(s, 'scaleNodes', 'shrink'))
  for (const [i, c] of before.entries())
    for (const [j, n] of c.nodes.entries())
      for (const key of Object.keys(n))
        assert.ok(Math.abs(edit.contours[i].nodes[j][key] - n[key]) < 1e-9)
})

test('whole-node steps handle open pen spines and affect only the active cut in cut mode', () => {
  const item = {
    ...penDefaults,
    id: 'a',
    spine: 'M0 20L200 20',
    penMode: 'bezier',
    cuts: ['M0 0H2V2Z', 'M10 10H50V50H10Z'],
  }
  refresh(item)
  const size = item.size
  const s = nodeState(item)
  assert.ok(editSelection(s, 'scaleNodes', 'grow'))
  assert.equal(item.spine, 'M-5 20L205 20')
  assert.equal(item.size, size)
  const before = structuredClone(item)
  s.mode = 'cuts'
  assert.ok(editSelection(s, 'scaleNodes', 'grow'))
  assert.equal(item.cuts[1], 'M9 9L51 9L51 51L9 51Z')
  assert.deepEqual({ ...item, cuts: before.cuts }, before)
  const dot = { id: 'dot', d: 'M5 5' }
  assert.equal(editSelection(nodeState(dot), 'scaleNodes', 'shrink'), false)
  assert.equal(dot.d, 'M5 5')
})

test('node type conversion gives open endpoints one handle and preserves neighboring nodes', () => {
  const item = { d: 'M0 0L30 0L30 60 M100 100L160 100L160 160Z' }
  const edit = nodeEdit({}, item)
  const [open, closed] = edit.contours
  const [start, corner, end] = open.nodes
  const untouched = structuredClone([end, ...closed.nodes.slice(1)])
  edit.selected.add(start).add(corner).add(closed.nodes[0])
  assert.equal(setNodeType(edit, false), false)
  assert.ok(setNodeType(edit, true))
  assert.equal(start.inX, start.x)
  assert.equal(start.inY, start.y)
  assert.ok(start.outX > start.x)
  assert.ok(corner.inX < corner.x && corner.outX > corner.x)
  assert.ok(closed.nodes[0].inY > closed.nodes[0].y && closed.nodes[0].outY < closed.nodes[0].y)
  assert.deepEqual([end, ...closed.nodes.slice(1)], untouched)
  assert.deepEqual(editablePath(item.d), edit.contours)
  assert.equal(setNodeType(edit, true), false)
  assert.ok(setNodeType(edit, false))
  assert.ok(!item.d.includes('C'))
})

test('insert preserves the entire cubic and targets the requested contour under a skewed transform', () => {
  const item = {
    d: 'M-100 -100L-50 -100 M0 0C0 100 100 100 100 0L100 150L0 150Z',
    m: [2, 0.5, 0.25, 1, 10, 20],
  }
  const edit = nodeEdit({}, item)
  const original = new paper.CompoundPath({ pathData: item.d, insert: false }).children[1]
  assert.equal(nearestSegment(item, { x: 500, y: 500 }, 5), undefined)
  const hit = nearestSegment(item, { x: 128.75, y: 120 }, 5)
  assert.ok(insertNode(edit, hit))
  assert.equal(edit.contours[1].nodes.length, 5)
  assert.ok(edit.selected.has(edit.contours[1].nodes[1]))
  const next = new paper.CompoundPath({ pathData: item.d, insert: false }).children[1]
  assert.ok(Math.abs(original.area - next.area) < 1e-7)
  for (let i = 0; i <= 100; i++) {
    const p = original.curves[0].getPointAtTime(i / 100)
    assert.ok(p.getDistance(next.getNearestPoint(p)) < 1e-4)
  }
  assert.equal(paper.project.activeLayer.children.length, 0)
})

test('deleting open endpoints clears only the unused handles and retains exact coordinates', () => {
  const item = { d: 'M0 0C1 2 3 5 4 4C6 4 7 5 8 8C9 7 12 7 14 5 M0.000023 0L0.000024 0' }
  const edit = nodeEdit({}, item)
  const [a, b, c, d] = edit.contours[0].nodes
  edit.selected.add(a).add(d)
  assert.ok(deleteNodes(edit))
  assert.equal(b.inX, b.x)
  assert.equal(c.outY, c.y)
  assert.equal(b.outX, 6)
  assert.equal(c.inY, 5)
  const [curve, line] = editablePath(item.d)
  assert.equal(curve.closed, false)
  assert.deepEqual(curve.nodes, [b, c])
  assert.equal(line.nodes[0].x, 0.000023)
  edit.selected.add(b)
  assert.equal(deletionLimit(edit), 2)
  assert.equal(deleteNodes(edit), false)
})

test('a collapsed hole blocks the whole deletion and a valid edit keeps colors, cuts and other contours', () => {
  const item = {
    id: 'a',
    d: 'M0 0H50H100V100H0Z M20 20V80H80V20Z',
    contourFills: ['blue', 'blue'],
    cuts: ['M0 0H3V3Z'],
    m: [1, 0, 0, 1, 3, 7],
  }
  const s = {
    doc: { layers: [{ id: 'l', visible: true, opacity: 1, items: [item] }] },
    ids: new Set(['a']),
    mode: 'nodes',
  }
  const before = structuredClone(item)
  const edit = nodeEdit(s, item)
  const [outer, hole] = edit.contours
  edit.selected.add(outer.nodes[1]).add(hole.nodes[0]).add(hole.nodes[2])
  assert.equal(deletionLimit(edit), 3)
  assert.equal(editSelection(s, 'delete'), false)
  assert.deepEqual(item, before)
  edit.selected.delete(hole.nodes[2])
  assert.ok(editSelection(s, 'delete'))
  assert.deepEqual(
    editablePath(item.d).map((c) => [c.nodes.length, c.closed]),
    [
      [4, true],
      [3, true],
    ],
  )
  assert.deepEqual({ ...item, d: before.d }, before)
  assert.equal(editSelection(s, 'delete'), false)
  assert.equal(s.doc.layers[0].items[0], item)
  edit.selected.add(outer.nodes[0])
  item.d = before.d
  assert.equal(editSelection(s, 'delete'), false)
  assert.deepEqual(item, before)
})
