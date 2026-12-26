import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { simplifyPath } from '../src/geometry/simplify.js'
import { eraserPath, editablePath } from '../src/geometry/index.js'
import { penDefaults, presetPen } from '../src/geometry/pen-style.js'
import { refresh } from '../src/scene/source.js'
import { materialize } from '../src/scene/geometry.js'
import { pathPieces, previewNodeReduction, reduceSelectedNodes } from '../src/scene/path-operations.js'

function contours(d) {
  return new paper.CompoundPath({ pathData: d, insert: false }).children
}
test('simplification keeps straight corners, winding, holes, and open endpoints', () => {
  const d = 'M0 0H25H50H75H100V100H50H0Z M20 20V80H80V20H20Z M0 200L20 200L40 200L60 200'
  const r = simplifyPath(d)
  assert.ok(r.after < r.before)
  const [outside, hole, line] = contours(r.d)
  assert.equal(outside.area, 10000)
  assert.equal(hole.area, -3600)
  assert.equal(hole.closed, true)
  assert.equal(line.closed, false)
  assert.equal(line.firstSegment.point.x, 0)
  assert.equal(line.lastSegment.point.x, 60)
  assert.equal(line.segments.length, 2)
  assert.equal(
    r.after,
    editablePath(r.d).reduce((total, c) => total + c.nodes.length, 0),
  )
})

test('automatic curve fitting reduces eraser and compound paths without changing simple shapes', () => {
  const circle = 'M40 60C40 33 80 33 80 60C80 87 40 87 40 60Z'
  assert.equal(simplifyPath(circle).d, circle)
  const eraser = eraserPath(
    Array.from({ length: 151 }, (_, k) => ({ x: k * 3, y: 40 * Math.sin(k / 12) })),
    12,
  )
  const ring = (r) =>
    Array.from({ length: 120 }, (_, i) => {
      const a = (i * Math.PI) / 60
      return (i ? 'L' : 'M') + r * Math.cos(a) + ' ' + r * Math.sin(a)
    }).join('') + 'Z'
  for (const d of [eraser, ring(50) + ring(12)]) {
    const result = simplifyPath(d)
    assert.ok(result.after < result.before)
    const first = contours(d),
      next = contours(result.d)
    assert.equal(first.length, next.length)
    for (const [j, c] of first.entries()) {
      for (let k = 0; k < 180; k++) {
        const p = c.getPointAt((k * c.length) / 180)
        assert.ok(next[j].getNearestPoint(p).getDistance(p) < 1.2)
      }
    }
  }
  assert.equal(paper.project.activeLayer.children.length, 0)
})
test('batch simplification preserves per-contour color, clipping, groups and live text', () => {
  const d = 'M0 0H20H40H60H80H100V100H0Z M30 30V70H70V30Z'
  const a = {
    id: 'a',
    d,
    groups: ['g'],
    m: [2, 0, 0, 2, 10, 30],
    fill: 'blue',
    cuts: ['M0 0H3V3Z'],
    patches: [{ fill: 'tomato', d }],
    contourFills: ['blue', 'blue'],
  }
  const b = { id: 'b', d, groups: ['g'], stroke: 'red', width: 2 }
  const c = { id: 'c', d, text: { value: '안녕' } }
  const original = structuredClone([a, b, c])
  const state = {
    doc: { layers: [{ id: 'l', visible: true, opacity: 1, items: [a, b, c] }] },
    ids: new Set(['a', 'b', 'c']),
    simplify: 40,
  }
  const result = reduceSelectedNodes(state)
  assert.ok(result.before > result.after)
  assert.notEqual(a.d, d)
  assert.notEqual(b.d, d)
  assert.deepEqual([{ ...a, d }, { ...b, d }, c], original)
})

test('baking a densely sampled freehand stroke removes over two thirds of its outline nodes', () => {
  const pen = {
    ...penDefaults,
    id: 'wave',
    fill: 'black',
    penMode: 'free',
    points: Array.from({ length: 151 }, (_, k) => ({
      x: 100 + k * 5,
      y: 500 + 100 * Math.sin(k / 15),
    })),
  }
  refresh(pen)
  const [face] = pathPieces(pen, false)
  const count = (d) => editablePath(d).reduce((total, path) => total + path.nodes.length, 0)
  assert.ok(count(face.d) < count(pen.d) / 3)
  const preview = previewNodeReduction({
    doc: { layers: [{ id: 'l', visible: true, opacity: 1, items: [face] }] },
    ids: new Set([face.id]),
    simplify: 100,
  })
  assert.equal(preview.before, count(face.d))
  assert.ok(preview.after < preview.before)
})

test('baking a closed calligraphy stroke reduces sampling nodes and preserves its hole', () => {
  const pen = {
    ...presetPen('flat'),
    id: 'calligraphy',
    penMode: 'bezier',
    spine: 'M250 450C250 200 550 100 650 300C850 520 660 780 410 680C310 630 250 550 250 450Z',
    size: 26,
    fill: 'blue',
    opacity: 0.75,
    m: [2, 0, 0, 2, 10, 30],
  }
  refresh(pen)
  const original = contours(pen.d)
  const [baked] = pathPieces(pen, false)
  const outline = contours(baked.d)
  assert.equal(baked.spine, undefined)
  assert.equal(baked.opacity, pen.opacity)
  assert.deepEqual(baked.m, pen.m)
  assert.equal(outline.length, 2)
  assert.ok(outline[0].clockwise !== outline[1].clockwise)
  for (const after of outline) {
    const before = original.find((path) => path.clockwise === after.clockwise)
    assert.ok(after.segments.length < before.segments.length / 3)
    for (let k = 0; k < 160; k++) {
      const point = before.getPointAt((k * before.length) / 160)
      assert.ok(after.getNearestPoint(point).getDistance(point) * 2 < 0.45)
    }
  }
})

test('a tight bend that touches its outline does not block simplification of the rest of the stroke', () => {
  const pen = {
    ...presetPen('taper'),
    id: 'tight-bend',
    penMode: 'bezier',
    spine: 'M100 200L400 500L401 499L1000 700',
    size: 14,
    fill: 'blue',
  }
  refresh(pen)
  const outline = materialize(pen)
    .map(({ d }) => d)
    .join('')
  const before = new paper.CompoundPath({ pathData: outline, insert: false })
  assert.ok(before.getCrossings().length > 0)
  const [baked] = pathPieces(pen, false)
  const after = new paper.CompoundPath({ pathData: baked.d, insert: false })
  assert.ok(after.children[0].segments.length < before.children[0].segments.length / 4)
  assert.equal(after.children.length, before.children.length)
  assert.equal(after.getCrossings().length, before.getCrossings().length)
})

test('a higher strength keeps the best valid reduction of a baked pencil outline', () => {
  const pen = {
    ...presetPen('pencil'),
    id: 'pencil',
    penMode: 'bezier',
    spine: 'M100 420C300 100 450 680 650 390S960 100 1110 350',
    size: 5,
    fill: 'black',
  }
  refresh(pen)
  const [face] = pathPieces(pen, false)
  const original = face.d
  const state = {
    doc: { layers: [{ id: 'l', visible: true, opacity: 1, items: [face] }] },
    ids: new Set([face.id]),
    simplify: 100,
  }
  // Request maximum strength first so the outcome cannot depend on dragging through 50%.
  const strongest = previewNodeReduction(state)
  const medium = previewNodeReduction({ ...state, simplify: 50 })
  assert.ok(medium.after < medium.before)
  assert.ok(strongest.after <= medium.after)

  let previous = strongest.before
  for (let simplify = 1; simplify <= 100; simplify++) {
    const { after } = previewNodeReduction({ ...state, simplify })
    assert.ok(
      after <= previous,
      `Strength ${simplify}% pushed the node count from ${previous} to ${after}`,
    )
    previous = after
  }
  assert.equal(face.d, original)
  assert.deepEqual(reduceSelectedNodes(state), { before: strongest.before, after: strongest.after })
  assert.equal(face.d, strongest.edits[0].d)
})
