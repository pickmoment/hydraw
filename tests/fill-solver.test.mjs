import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { traceFill } from '../src/geometry/fill.js'
import { checkGaps } from '../src/geometry/gaps.js'
import { fillAt, previewFill, setFaceStyle } from '../src/scene/regions.js'
import { layer } from '../src/scene/model.js'

test('gap closing works at either side of a wall and preserves an enclosed single pixel', () => {
  const width = 100,
    height = 100,
    data = new Uint8ClampedArray(width * height * 4)
  const mark = (x, y) => (data[(y * width + x) * 4 + 3] = 255)
  for (let i = 10; i <= 90; i++) {
    if (i < 45 || i >= 49) mark(i, 10)
    mark(i, 90)
    mark(10, i)
    mark(90, i)
  }
  for (let i = 39; i <= 41; i++) {
    mark(39, i)
    mark(41, i)
    mark(i, 39)
    mark(i, 41)
  }
  const fill = (x, y, gap = 5) => traceFill({ width, height, data }, x, y, gap)?.d
  const expected = fill(50, 50)
  assert.ok(expected)
  for (const i of [1, 2]) {
    for (const [x, y] of [
      [10 + i, 50],
      [90 - i, 50],
      [50, 10 + i],
      [50, 90 - i],
      [46, 10 + i],
      [10 + i, 10 + i],
    ])
      assert.equal(fill(x, y), expected)
  }
  assert.equal(fill(50, 11, 3), undefined)
  assert.equal(fill(50, 9), undefined)
  assert.equal(fill(50, 10), undefined)
  const detail = new paper.CompoundPath({ pathData: fill(40, 40), insert: false })
  assert.ok(detail.contains([40.5, 40.5]) && !detail.contains([43, 43]))
})

test('a large sketch and an empty artwork reference share the same non-mutating preview and drag result', () => {
  const destination = layer('Paint')
  const doc = { width: 4096, height: 4096, layers: [destination] }
  const dividers = ['M3000 3000H3200V3200H3000Z', 'M3100 3000V3200']
  const ref = { sources: [destination], mode: 'all', dividers }
  const p = { x: 3050, y: 3050 },
    q = { x: 3150, y: 3050 }
  const left = previewFill(doc, ref, destination, p, 5)
  assert.ok(left.d)
  assert.deepEqual(previewFill(doc, { ...ref, sources: [] }, destination, p, 0), left)
  const outside = previewFill(doc, ref, destination, { x: 300, y: 200 }, 5)
  const background = new paper.CompoundPath({ pathData: outside.d, insert: false })
  assert.ok(background.contains([0.5, 0.5]) && background.contains([4095.5, 4095.5]))
  assert.ok(!background.contains([p.x, p.y]) && !background.contains([q.x, q.y]))
  assert.deepEqual(previewFill(doc, ref, destination, { x: 4095, y: 0 }, 5), outside)
  assert.equal(destination.items.length, 0)
  const visited = new Set()
  const painted = []
  const drag = (points) =>
    fillAt(
      doc,
      ref,
      destination,
      points,
      '#aa00bb',
      5,
      { overpaint: true, coatOpacity: 0.4 },
      (face, point) => painted.push(point),
      visited,
    )
  assert.equal(drag([p, p, q]), undefined)
  assert.equal(drag([q, p]), '')
  assert.deepEqual(painted, [p, q])
  assert.equal(destination.items.length, 2)
  assert.equal(destination.items[0].d, left.d)
  assert.ok(destination.items.every((i) => i.bucket && !i.underpaint))
  dividers.pop()
  assert.notEqual(previewFill(doc, { ...ref, sources: [] }, destination, p).d, left.d)
})

test('paper edges close divider cells in the sketch, mixed fill and gap preview', () => {
  const doc = { width: 120, height: 100 }
  const data = new Uint8ClampedArray(doc.width * doc.height * 4)
  for (const [line, x, y, size] of [
    ['M40 0V100', 70, 0, 4000],
    ['M-10 30H140', 0, 80, 3600],
    ['M0 40H50V0', 70, 80, 2000],
    ['M0 20H40V80H0', 10, 50, 9600],
  ]) {
    const dividers = Object.freeze([line])
    const mask = { ...doc, dividers }
    const { d } = traceFill(mask, 0, 0)
    const other = traceFill(mask, x, y).d
    const area = new paper.CompoundPath({ pathData: d, insert: false })
    assert.ok(area.contains([0.5, 0.5]) && !area.contains([x + 0.5, y + 0.5]))
    assert.equal(traceFill({ ...mask, data }, 0, 0, 5).d, d)
    assert.equal(traceFill({ ...mask, data }, x, y, 5).d, other)
    const preview = checkGaps(doc, dividers, { x: 0, y: 0 })
    assert.equal(preview.size, size)
    assert.equal(preview.d, d)
    assert.equal(checkGaps(doc, dividers, { x, y }).size, 12000 - size)
  }
  for (const dividers of [[], ['M50 0V99'], ['M20 20H80']]) {
    assert.equal(traceFill({ ...doc, dividers }, 0, 0), null)
    assert.equal(traceFill({ ...doc, dividers, data }, 0, 0), null)
  }
})

test('grouped gap previews exclude unrelated loose ends and match the resulting fill', () => {
  const doc = { width: 130, height: 100 }
  const dividers = ['M10 10H90V44', 'M90 48V90H10V14', 'M100 10H110V90H100V14']
  const { group, gaps } = checkGaps(doc, dividers, { x: 30, y: 30 })
  assert.deepEqual(gaps, [])
  assert.equal(group.bridges.length, 2)
  assert.equal(group.size, 6400)
  assert.equal(
    group.d,
    traceFill({ ...doc, dividers: [...dividers, ...group.bridges.map((g) => g.bridge)] }, 30, 30).d,
  )
})

test('face controls replace grain and look values, preserving an earlier coat on a patch', () => {
  const face = { i: { patches: [{ d: 'M0 0H10V10Z' }] }, index: 0 }
  const style = {
    medium: 'oil',
    strength: 0.7,
    character: 0,
    grainScale: 2,
    grainAngle: 45,
    look: 'pop',
    lookStrength: 0.2,
  }
  setFaceStyle(face, '#112233', style)
  setFaceStyle(
    face,
    '#445566',
    { overpaint: true, coatOpacity: 0.5, look: 'plain', medium: 'plain' },
    null,
    null,
    true,
  )
  const patch = face.i.patches[0]
  for (const [field, value] of Object.entries(style)) {
    assert.equal(patch[field], undefined)
    assert.equal(patch.underpaint[0][field], value)
  }
})
