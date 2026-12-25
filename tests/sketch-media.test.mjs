import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { paperGap } from '../src/effects/tiles.js'
import { washPaint } from '../src/effects/paint.js'
import { evaluate } from '../src/scene/object.js'
import { clipMergeWarning } from '../src/scene/clip-merge.js'

test('clipping preserves paper gaps and does not cut a fresh bleeding edge', () => {
  const layer = (medium, strength = 1) => ({
    items: [{ d: 'M0 0H100V100H0Z', fill: '#abcdef', medium, strength }],
  })
  for (const medium of ['wetwash', 'hatch', 'crosshatch']) {
    assert.ok(clipMergeWarning(layer(medium), layer('plain')))
    assert.equal(clipMergeWarning(layer(medium, 0), layer('plain')), '')
  }
  assert.equal(clipMergeWarning(layer('plain'), layer('hatch')), '')
  assert.ok(clipMergeWarning(layer('plain'), layer('wetwash')))
})

test('hatching leaves paper visible, and crossing adds a second set of marks', () => {
  let open = 0
  let extra = 0
  let thick = 0
  for (let y = 0; y < 96; y++)
    for (let x = 0; x < 96; x++) {
      const gap = paperGap('hatch', x, y, 0.5)
      const cross = paperGap('crosshatch', x, y, 0.5)
      assert.ok(cross >= 0 && cross <= gap && gap <= 1)
      if (gap === 1) open++
      if (gap === 1 && cross < 0.2) extra++
      if (paperGap('hatch', x, y, 1) === 1) thick++
    }
  assert.ok(open > 5000 && open < 8000)
  assert.ok(extra > 300)
  assert.ok(thick < open)
})

test('the paper masks wrap at both tile seams and the wash leaves fully dry spots', () => {
  let dry = 0
  for (const medium of ['hatch', 'crosshatch', 'wetwash']) {
    for (let i = -512; i < 0; i++) {
      const gap = (x, y) => paperGap(medium, x, y, 0.7)
      const value = gap(i, -i)
      assert.ok(Math.abs(value - gap(i + 512, -i)) < 1e-10)
      assert.ok(Math.abs(value - gap(i, -i - 512)) < 1e-10)
      if (medium === 'wetwash' && value === 1) dry++
    }
  }
  assert.ok(dry > 0 && dry < 256)
})

test('wash flows across a straight edge without changing the editable path or holes', () => {
  const d = 'M10 10H210V210H10ZM60 60V160H160V60Z'
  const item = { d, fill: '#345678', medium: 'wetwash', strength: 1 }
  const source = evaluate(item).paints[0]
  const wash = washPaint(source)
  assert.equal(source.d, d)
  assert.equal(washPaint(source), wash)
  assert.equal(washPaint({ ...source }).d, wash.d)
  const path = new paper.CompoundPath({ pathData: wash.d, insert: false })
  assert.equal(path.children.length, 2)
  assert.ok(!path.contains([110, 110]))
  const top = path.children[0].segments
    .map((s) => s.point)
    .filter((p) => p.x > 20 && p.x < 200 && p.y < 20)
  assert.ok(top.some((p) => p.y < 9))
  assert.ok(top.some((p) => p.y > 11))
  for (const option of [{ medium: 'watercolor' }, { strength: 0 }, { character: 0 }, { stroke: true }])
    assert.equal(washPaint({ ...source, ...option }).d, d)
  item.character = 0.75
  assert.notEqual(washPaint(evaluate(item).paints[0]).d, wash.d)
})
