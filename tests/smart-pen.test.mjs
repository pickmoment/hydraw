import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { penLine, penOutline } from '../src/geometry/pen.js'
import { penDefaults, penPresets, presetPen, validPenSettings } from '../src/geometry/pen-style.js'
import { exportSVG } from '../src/io/svg.js'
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

test('a turning pen keeps the relative angle on bends, caps and dashes', () => {
  const pen = { ...presetPen('flat'), size: 20, smoothing: 0, spine: 'M20 20H120V120' }
  const style = pen.penStyle
  style.followDirection = true
  const narrow = shape(penOutline(pen))
  assert.ok(narrow.contains([12, 20]) && narrow.contains([120, 128]))
  assert.ok(!narrow.contains([60, 25]) && !narrow.contains([125, 70]))
  style.directionOffset = 90
  const broad = shape(penOutline(pen))
  assert.ok(broad.contains([60, 25]) && broad.contains([125, 70]))
  assert.ok(!broad.contains([12, 20]) && !broad.contains([120, 128]))
  style.directionOffset = 35
  for (const dash of ['solid', 'dot', 'dash']) {
    style.dash = dash
    const a = shape(penOutline({ ...pen, spine: 'M20 20H160' })).bounds
    const b = shape(penOutline({ ...pen, spine: 'M20 20V160' })).bounds
    assert.ok(Math.abs(a.height - b.width) < 0.01)
    assert.ok(Math.abs(a.width - b.height) < 0.01)
  }
  assert.ok(validPenSettings(pen))
  assert.equal(itemRecord(pen).penStyle.directionOffset, 35)
  style.directionOffset = 181
  assert.ok(!validPenSettings(pen))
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

test('all pen presets produce finite, storable outlines from sampled freehand curves', () => {
  for (const tip of Object.keys(penPresets)) {
    const item = {
      ...presetPen(tip),
      id: tip,
      fill: '#112233',
      smoothing: penDefaults.smoothing,
      penMode: 'free',
      points: Array.from({ length: 46 }, (_, k) => ({
        x: 180 + (840 * k) / 45,
        y: 108 + 40.5 * Math.sin(k * 0.26),
        t: k * 16,
        p: 0.5,
      })),
    }
    refresh(item)
    assert.match(item.spine, /^M/, tip)
    assert.doesNotMatch(item.d, /NaN|Infinity/, tip)
    assert.ok(shape(item.d).bounds.width > 800, tip)
    assert.ok(sameItem(itemRecord(item), item), tip)
  }
  assert.ok(presetPen('highlight').opacity < presetPen('marker').opacity)
})

test('ruled fountain strokes waver and dry out without changing the editable centerline', () => {
  const item = {
    ...presetPen('fountain'),
    id: 'ink',
    fill: '#112233',
    smoothing: 0,
    penMode: 'line',
    points: [
      { x: 10, y: 20 },
      { x: 610, y: 20 },
    ],
  }
  refresh(item)
  const stored = itemRecord(item)
  const outline = shape(item.d)
  assert.equal(item.spine, penLine(item.points, 0))
  assert.ok(outline.children.length >= 4)
  assert.ok(outline.contains([10, 20]) && outline.contains([610, 20]))
  assert.ok(outline.children.every((c) => c.closed))
  refresh(stored)
  assert.deepEqual(stored, item)
  Object.assign(item.penStyle, { skips: 0, grain: 0, sensitivity: 0, taperEnd: 0, roughness: 0 })
  refresh(item)
  const continuous = shape(item.d)
  assert.equal(continuous.children.length, 1)
  assert.ok(continuous.bounds.height > item.size + 1)
  const svg = exportSVG({
    width: 640,
    height: 40,
    bg: '#fff',
    layers: [{ visible: true, opacity: 1, blend: 'normal', name: 'Ink', items: [item] }],
  })
  assert.ok(svg.includes(item.d))
  item.penStyle.wobble = 0
  refresh(item)
  assert.equal(shape(item.d).bounds.height, item.size)
  assert.equal(item.spine, stored.spine)
  assert.equal(sameItem(item, stored), false)
})

test('fountain texture survives baking and legacy pens do not need ink settings', () => {
  const pen = { ...presetPen('fountain'), smoothing: 0, spine: line, fill: '#223344', id: 'ink' }
  refresh(pen)
  const [baked] = pathPieces(pen, false)
  const view = evaluate(itemRecord(baked))
  assert.equal(view.ink, true)
  assert.equal(view.texture, pen.penStyle.grain)
  assert.equal(validPenSettings(pen), true)
  pen.penStyle.skips = 1.1
  assert.equal(validPenSettings(pen), false)
  const legacy = { ...presetPen('pencil'), smoothing: 0 }
  delete legacy.penStyle.skips
  delete legacy.penStyle.wobble
  assert.equal(validPenSettings(legacy), true)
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
