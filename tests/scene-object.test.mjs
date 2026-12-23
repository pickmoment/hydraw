import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluate, recolor } from '../src/scene/object.js'
import { pathPieces, replaceObject } from '../src/scene/path-operations.js'
import { exportSVG } from '../src/io/svg.js'

const square = 'M0 0H100V100H0Z'
const mask = 'M40 -5H60V105H40Z'

test('one paint stack serves all editable sources and invalidates independently of the transform', () => {
  const i = {
    d: square,
    rule: 'evenodd',
    fill: 'red',
    stroke: 'blue',
    width: 4,
    cuts: [mask],
    patches: [
      { d: square, fill: 'green', stroke: true },
      { d: square, fill: 'black' },
    ],
  }
  const initial = evaluate(i)
  assert.equal(evaluate(i), initial)
  for (const source of [{ points: [] }, { balls: [] }, { text: { width: 100, height: 100 } }, {}])
    assert.deepEqual(evaluate({ ...i, ...source }).paints, initial.paints)
  assert.deepEqual(
    initial.paints.map((p) => [p.color, p.index]),
    [
      ['red', undefined],
      ['black', 1],
      ['blue', undefined],
      ['green', 0],
    ],
  )
  i.m = [1, 0, 0, 1, 15, 20]
  const moved = evaluate(i)
  assert.notEqual(initial, moved)
  assert.equal(moved.paints, initial.paints)
  recolor(i, 'yellow')
  const changed = evaluate(i)
  assert.equal(changed.geometry, initial.geometry)
  assert.deepEqual(
    changed.paints.map((p) => p.color),
    ['yellow', 'blue'],
  )
  i.cuts = []
  assert.notEqual(evaluate(i).geometry, initial.geometry)
  assert.equal(pathPieces(i, true), null)
})

test('bake and split preserve contour colors, inner holes, matrix, patches and stacking order', () => {
  const item = {
    id: 'source',
    d: square + 'M10 10V25H25V10Z' + 'M120 0H160V100H120Z',
    fill: 'red',
    contourFills: ['red', 'red', 'blue'],
    m: [2, 0, 0, 2, 12, 14],
    patches: [{ d: square, fill: 'orange' }],
    cuts: [mask],
  }
  const original = structuredClone(item)
  const [baked] = pathPieces(item, false)
  assert.deepEqual(item, original)
  assert.equal(baked.cuts, undefined)
  assert.equal(baked.id, item.id)
  assert.deepEqual(baked.contourFills, ['red', 'red', 'red', 'blue'])
  const pieces = pathPieces(baked, true)
  assert.deepEqual(
    pieces.map((p) => p.fill),
    ['red', 'red', 'blue'],
  )
  assert.equal(new Set(pieces.map((p) => p.id)).size, 3)
  assert.deepEqual(pieces[0].m, item.m)
  assert.deepEqual(pieces[0].patches, item.patches)
  assert.notEqual(pieces[0].patches, pieces[1].patches)
  const layer = { id: 'ink', visible: true, opacity: 1, items: [{ id: 'a' }, item, { id: 'b' }] }
  const state = { selected: item.id, doc: { layers: [layer] }, pin: 'other' }
  assert.equal(replaceObject(state, item, pieces), false)
  state.pin = null
  assert.ok(replaceObject(state, item, pieces))
  assert.deepEqual(
    layer.items.map((i) => i.id),
    ['a', ...pieces.map((i) => i.id), 'b'],
  )
  assert.equal(state.selected, pieces[0].id)
})

test('SVG uses the same channels, clip rules and visible paint order as the canvas', () => {
  const i = {
    d: square,
    fill: 'green',
    stroke: 'blue',
    width: 6,
    patches: [
      { d: square, fill: 'pink', stroke: true },
      { d: square, fill: 'orange' },
    ],
    cuts: [mask],
  }
  const svg = exportSVG({
    width: 120,
    height: 120,
    bg: 'white',
    layers: [{ visible: true, opacity: 1, items: [i] }],
  })
  const colors = Array.from(
    svg.split('</defs>')[1].matchAll(/(?:fill|stroke)="(green|orange|blue|pink)"/g),
    (m) => m[1],
  )
  assert.deepEqual(
    colors,
    evaluate(i).paints.map((p) => p.color),
  )
  assert.match(svg, /clip-rule="nonzero"/)
  assert.match(svg, /clip-rule="evenodd"/)
  assert.equal(svg.match(/<mask /g).length, 1)
})
