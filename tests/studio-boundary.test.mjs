import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { studioBoundary } from '../src/watercolor/guides.js'
import { traceFill } from '../src/geometry/fill.js'

paper.setup([120, 100])

const layer = (...dividers) => ({ visible: true, opacity: 1, dividers })
const cell = ({ dividers }, x = 30) => traceFill({ width: 120, height: 100, dividers }, x, 50)?.d

test('studio joins loose ends to the current paper edges within tolerance', () => {
  const layers = [layer('M60 4V94')]
  const doc = { width: 120, height: 100 }
  assert.equal(cell(studioBoundary(layers, 5, doc)), undefined)
  const joined = studioBoundary(layers, 6, doc)
  assert.equal(joined.joins.length, 2)
  assert.equal(cell(joined), cell(layer('M60 0V100')))
  assert.notEqual(cell(joined), cell(joined, 80))
  assert.equal(studioBoundary(layers, 6, { ...doc, height: 110 }).joins.length, 1)
  assert.deepEqual(layers, [layer('M60 4V94')])
})

test('studio joins multiple small gaps across visible layers without changing the sketch', () => {
  const left = layer('M10 10H90V44')
  const right = layer('M90 52V90H10V14')
  const layers = [left, right]
  const original = structuredClone(layers)
  for (const gap of [0, 4, 7]) assert.equal(cell(studioBoundary(layers, gap)), undefined)
  const joined = studioBoundary(layers, 8)
  assert.equal(joined.joins.length, 2)
  assert.equal(cell(joined), cell(layer('M10 10H90V90H10Z')))
  assert.deepEqual(layers, original)
  right.visible = false
  assert.equal(cell(studioBoundary(layers, 8)), undefined)
  right.visible = true
  right.dividers = ['M90 53V90H10V14']
  assert.equal(cell(studioBoundary(layers, 8)), undefined)
  assert.ok(cell(studioBoundary(layers, 9)))
})

test('a loose divider inside a closed outline separates cells only within the chosen tolerance', () => {
  const layers = [layer('M10 10H90V90H10Z', 'M50 10V85')]
  const joined = studioBoundary(layers, 5)
  assert.equal(joined.joins.length, 1)
  assert.notEqual(cell(joined), cell(joined, 70))
  const open = studioBoundary(layers, 0)
  assert.deepEqual(open.joins, [])
  assert.equal(cell(open), cell(open, 70))
})

test('a single hand-drawn loop can close at its own ends while an open arc stays open', () => {
  const layers = [layer('M10 10Q50 2 90 10V90H10V16')]
  assert.ok(cell(studioBoundary(layers, 6)))
  assert.equal(cell(studioBoundary(layers, 5)), undefined)
  assert.equal(cell(studioBoundary([layer('M10 10H90V90H10')], 32)), undefined)
})
