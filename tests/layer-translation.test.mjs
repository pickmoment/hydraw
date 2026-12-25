import { test } from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { layer, project } from '../src/scene/model.js'
import { History } from '../src/storage/history.js'
import { translateLayers } from '../src/ui/panels/layer-operations.js'

function drawing() {
  const doc = project()
  const shared = [0, 2, -3, 0, 80, 90]
  const guides = layer('guides')
  guides.dividers = ['M10 20C10 40 30 40 30 20', 'M30 20L10 20']
  guides.parts = [{ source: 'custom', indices: [0, 1] }]
  const shapes = layer('shapes', 'custom', [
    { id: 'one', d: 'M0 0H5V5Z', m: shared, groups: ['pair'] },
    { id: 'two', d: 'M5 5H10V10Z', m: shared, groups: ['pair'] },
    { id: 'three', d: 'M20 20H25V25Z' },
  ])
  doc.layers[0].items.push({ id: 'other', d: 'M80 80H85V85Z', m: shared })
  doc.layers.push(guides, shapes)
  return doc
}

test('moving checked layers offsets items and guides in canvas space as one reversible edit', () => {
  const doc = drawing()
  const history = new History(doc)
  const original = history.get()
  const [other, guides, shapes] = doc.layers
  assert.ok(translateLayers([guides, shapes], 12.5, -7))
  assert.deepEqual(other, original.layers[0])
  assert.deepEqual(guides.parts, original.layers[1].parts)
  const curve = new paper.Path({ pathData: guides.dividers[0], insert: false })
  assert.deepEqual(
    curve.segments.map(({ point }) => [point.x, point.y]),
    [
      [22.5, 13],
      [42.5, 13],
    ],
  )
  assert.equal(curve.firstSegment.handleOut.y, 20)
  assert.deepEqual(
    shapes.items.map((i) => i.m),
    [
      [0, 2, -3, 0, 92.5, 83],
      [0, 2, -3, 0, 92.5, 83],
      [1, 0, 0, 1, 12.5, -7],
    ],
  )
  assert.deepEqual(
    shapes.items.map((i) => i.groups),
    [['pair'], ['pair'], undefined],
  )
  assert.ok(history.add(doc))
  assert.deepEqual(history.step(-1), original)
  assert.deepEqual(history.step(1), doc)
})

test('checked layer movement rejects a hidden or locked member and invalid offsets before changing anything', () => {
  for (const fields of [{ visible: false }, { locked: true }, { opacity: 0 }]) {
    const layers = drawing().layers.slice(1)
    Object.assign(layers[1], fields)
    const before = structuredClone(layers)
    assert.equal(translateLayers(layers, 5, 10), false)
    assert.deepEqual(layers, before)
  }
  const layers = drawing().layers
  const before = structuredClone(layers)
  for (const [x, y] of [
    [0, 0],
    [NaN, 1],
    [2, Infinity],
  ])
    assert.equal(translateLayers(layers, x, y), false)
  assert.deepEqual(layers, before)
})
