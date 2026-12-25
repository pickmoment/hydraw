import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { penLine, penOutline } from '../src/geometry/pen.js'
import { penDefaults, penPresets, presetPen } from '../src/geometry/pen-style.js'
import { evaluate } from '../src/scene/object.js'
import { pathPieces } from '../src/scene/path-operations.js'
import { nodeEdit, insertNode, shiftNodes } from '../src/scene/node-edit.js'
import { refresh } from '../src/scene/source.js'
import { itemRecord, sameItem } from '../src/storage/records.js'
import { timeline } from '../src/movie/timeline.js'

const line = 'M10 20L110 20'
const points = [
  { x: 10, y: 20, p: 0.15, t: 0 },
  { x: 110, y: 20, p: 0.9, t: 150 },
]
const shape = (d) => new paper.CompoundPath({ pathData: d, insert: false })
test('basic pen width and cap geometry are independent of raw pressure', () => {
  const draw = (penStyle, size = 10) =>
    shape(
      penOutline({
        spine: line,
        size,
        penStyle: { ...penDefaults.penStyle, ...penStyle },
      }),
    )
  const pen = { ...penDefaults, spine: line, size: 10 }
  assert.equal(penOutline({ ...pen, points }), penOutline(pen))
  assert.equal(draw().bounds.width, 110)
  assert.equal(draw({ cap: 'butt' }).bounds.width, 100)
  assert.equal(draw({ cap: 'square' }).bounds.width, 110)
  const dashed = draw({ dash: 'dash' }, 6)
  assert.equal(dashed.children.length, 4)
  assert.ok(!dashed.contains([34, 20]))
  assert.ok(draw({ dash: 'dot' }, 6).children.length > 6)
})

test('a shared pen style combines dash length, nib angle, pressure and grain', () => {
  const item = {
    ...presetPen('round'),
    size: 20,
    id: 'mixed',
    spine: 'M10 20H170',
    points: [{ ...points[0] }, { ...points[1], x: 170 }],
    penMode: 'edited',
    fill: '#000',
    penStyle: {
      ...penDefaults.penStyle,
      dash: 'dash',
      cap: 'butt',
      aspect: 0.3,
      nibAngle: 90,
      sensitivity: 1,
      grain: 0.5,
    },
  }
  refresh(item)
  const outline = shape(item.d)
  assert.equal(outline.children.length, 2)
  assert.ok(Math.abs(outline.children[0].bounds.right - 70) < 0.001)
  assert.ok(Math.abs(outline.children[1].bounds.left - 110) < 0.001)
  assert.ok(!outline.contains([25, 27]))
  assert.ok(outline.contains([145, 27]))
  assert.equal(penOutline({ ...item, tip: 'highlight' }), item.d)
  assert.equal(evaluate(item).texture, 0.5)
  const [baked] = pathPieces(item, false)
  assert.equal(baked.texture, 0.5)
  assert.equal(baked.penStyle, undefined)
  const stored = itemRecord(item)
  assert.ok(sameItem(stored, item))
  item.penStyle.grain = 0.6
  assert.equal(sameItem(stored, item), false)
  assert.equal(stored.penStyle.grain, 0.5)
})

test('every pen supports dots, open curves, and closed paths with an empty interior', () => {
  for (const tip of Object.keys(penPresets)) {
    for (const spine of ['M20 20', 'M20 20C130 180 30 110 300 60', 'M20 20H200V200H20Z']) {
      const d = penOutline({ ...presetPen(tip), spine })
      assert.ok(d && !/NaN|Infinity/.test(d))
      assert.ok(shape(d).bounds.width > 0)
      if (spine.endsWith('Z')) assert.equal(shape(d).contains([100, 100]), false)
    }
  }
})
test('manual centerline editing does not regenerate nodes from old input samples', () => {
  const item = { ...penDefaults, points, penMode: 'free' }
  refresh(item)
  const edit = nodeEdit({}, item)
  assert.equal(edit.contours[0].nodes.length, 2)
  assert.ok(insertNode(edit, { part: 0, index: 0, time: 0.5 }))
  assert.ok(shiftNodes(edit, 0, 70))
  const d = item.spine
  assert.match(d, /60 90/)
  for (const tip of Object.keys(penPresets)) {
    Object.assign(item, presetPen(tip))
    refresh(item)
    assert.equal(item.spine, d)
    assert.equal(item.penMode, 'edited')
  }
  assert.equal(item.points, points)
})
test('replay draws partial cubic and closed pen paths without altering saved frames', () => {
  for (const spine of ['M10 30C50 5 70 60 100 40', 'M0 0H100V100H0Z', penLine(points)]) {
    const item = { ...penDefaults, spine, id: 'a', penMode: 'bezier' }
    refresh(item)
    const get = (n) => ({ layers: [{ visible: true, opacity: 1, items: n ? [item] : [] }] })
    const movie = timeline({ index: 1, get })
    const part = movie.frameAt(400).doc.layers[0].items[0]
    assert.ok(part.d && part.d !== item.d)
    assert.equal(movie.final.layers[0].items[0].spine, spine)
  }
})
