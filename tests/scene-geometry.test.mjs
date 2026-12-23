import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { geometry, materialize } from '../src/scene/geometry.js'

const square = 'M0 0H100V100H0Z'
const left = 'M-10 -2H30V102H-10Z'
const right = 'M25 -2H102V102H25Z'

function painted(parts, x, y) {
  return parts.filter(({ d, rule }) => {
    const p = new paper.CompoundPath({ pathData: d, fillRule: rule, insert: false })
    return p.contains([x, y])
  }).length
}

function assertBox(actual, expected) {
  for (const [key, value] of Object.entries(expected))
    assert.ok(Math.abs(actual[key] - value) < 1e-8, `${key}: ${actual[key]} ≠ ${value}`)
}

test('local snapshots survive transforms and recolors, and capture mutable geometry inputs', () => {
  const item = { d: square, fill: 'red', cuts: [left], points: [{ x: 4, y: 4 }] }
  const source = structuredClone(item)
  const shape = geometry(item)
  assert.equal(shape.rule, 'nonzero')
  assert.equal(shape.d, square)
  assert.deepEqual(shape.cuts, [left])
  assertBox(shape.bounds, { x: 30, y: 0, w: 70, h: 100 })
  const parts = materialize(item)
  assert.deepEqual(item, source)
  for (const value of [shape, shape.bounds, shape.cuts, parts, ...parts])
    assert.ok(Object.isFrozen(value))
  item.fill = 'blue'
  item.m = [0, -1, 1, 0, 200, 400]
  assert.equal(geometry(item), shape)
  assert.equal(materialize(structuredClone(item)), parts)
  item.cuts[0] = right
  const next = geometry(item)
  assert.notEqual(next, shape)
  assertBox(next.bounds, { x: 0, y: 0, w: 25, h: 100 })
  assert.deepEqual(shape.cuts, [left])
  item.d = 'M0 0H5V5H0Z'
  assert.equal(geometry(item).bounds.w, 5)
})

test('overlapping passes split a shape without restoring paint or changing the source', () => {
  const item = { d: square, cuts: ['M35 -2H50V70H35Z', 'M45 30H65V102H45Z'] }
  const parts = materialize(item)
  assert.equal(parts.length, 2)
  assert.equal(painted(parts, 12, 50), 1)
  assert.equal(painted(parts, 47, 50), 0)
  assert.equal(painted(parts, 78, 50), 1)
  assert.equal(painted(parts, 55, 12), 1)
  assert.equal(painted(parts, 40, 90), 1)
  item.cuts.push(left, right)
  assert.equal(geometry(item).empty, true)
  assert.deepEqual(geometry(item).bounds, { x: 0, y: 0, w: 0, h: 0 })
  assert.deepEqual(materialize(item), [])
  assert.equal(item.d, square)
})

test('nested holes stay attached to their own shells, even inside a mask', () => {
  const hole = 'M10 10H90V90H10Z'
  const island = 'M20 20H80V80H20Z'
  const counter = 'M30 30H70V70H30Z'
  for (const item of [
    { d: square + hole + island + counter, rule: 'evenodd' },
    { d: square, cuts: [hole + island, counter] },
    { d: square + 'M10 10V90H90V10Z' + island + 'M30 30V70H70V30Z' },
  ]) {
    const parts = materialize(item)
    assert.equal(parts.length, 2)
    assert.deepEqual(
      [5, 15, 25, 50].map((x) => painted(parts, x, 50)),
      [1, 0, 1, 0],
    )
    assert.ok(parts.every((p) => p.d.split('M').length === 3))
  }
})

test('winding and parity distinguish overlapping, cancelling and self-crossing contours', () => {
  const item = { d: square + 'M50 0H150V100H50Z' }
  assert.equal(materialize(item).length, 1)
  assert.equal(painted(materialize(item), 75, 20), 1)
  item.rule = 'evenodd'
  assert.equal(materialize(item).length, 2)
  assert.equal(painted(materialize(item), 75, 20), 0)
  item.d = square + square
  assert.equal(geometry(item).empty, true)
  assert.deepEqual(materialize(item), [])
  item.d = 'M0 0L100 100H0L100 0Z'
  assert.equal(materialize(item).length, 2)
})

test('baking preserves curves and does not insert temporary paths into the scene', () => {
  const item = { d: 'M0 0C0 100 100 100 100 0Z', cuts: [left] }
  const scene = paper.project?.activeLayer.children.length ?? 0
  const [part] = materialize(item)
  assert.match(part.d, /[cCsS]/)
  assert.equal(paper.project.activeLayer.children.length, scene)
  assert.equal(painted([part], 20, 10), 0)
  assert.equal(painted([part], 50, 70), 1)
  assert.equal(painted([part], 50, 80), 0)
})

test('editable text retains a layout box and reports overhanging ink separately', () => {
  const item = { d: 'M-5 2H70V25H-5Z', text: { width: 120, height: 45 } }
  const shape = geometry(item)
  assert.deepEqual(shape.bounds, { x: 0, y: 0, w: 120, h: 45 })
  assert.deepEqual(shape.inkBounds, { x: -5, y: 2, w: 75, h: 23 })
  item.text.width = 150
  assert.equal(geometry(item).bounds.w, 150)
  assert.equal(shape.bounds.w, 120)
  item.cuts = [left]
  assertBox(geometry(item).bounds, { x: 30, y: 2, w: 40, h: 23 })
})

test('outlined strokes keep conservative round cap bounds and separate masks', () => {
  const item = { d: 'M10 10H100', fill: 'none', stroke: 'blue', width: 10, cuts: [left] }
  const shape = geometry(item)
  assert.deepEqual(shape.bounds, { x: 5, y: 5, w: 100, h: 10 })
  assert.equal(shape.empty, false)
  assert.equal(materialize(item), null)
  assert.deepEqual(shape.cuts, [left])
  item.stroke = 'red'
  assert.equal(geometry(item), shape)
  item.width = 20
  assert.equal(geometry(item).bounds.h, 20)
  item.cuts = ['M-2 -2H112V22H-2Z']
  assert.equal(geometry(item).empty, true)
  assert.equal(materialize(item), null)
})

test('drawing defers boolean operations and a failed subtraction retains the source', (t) => {
  const item = { d: 'M0 0H123V90H0Z', cuts: [left] }
  const subtract = t.mock.method(paper.PathItem.prototype, 'subtract', () => {
    throw new Error('unresolved intersection')
  })
  const shape = geometry(item)
  assert.equal(shape.d, item.d)
  assert.deepEqual(shape.cuts, item.cuts)
  assert.equal(subtract.mock.callCount(), 0)
  assert.deepEqual(shape.bounds, { x: 0, y: 0, w: 123, h: 90 })
  assert.equal(shape.empty, false)
  assert.equal(materialize(item), null)
  assert.equal(subtract.mock.callCount(), 1)
})
