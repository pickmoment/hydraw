import test from 'node:test'
import assert from 'node:assert/strict'
import { History } from '../src/storage/history.js'

const doc = (docId) => ({
  docId,
  layers: [{ id: 'ink', items: [{ id: docId + '-stroke', d: 'M0 0' }] }],
})
test('history stores unchanged geometry once and discards an abandoned redo branch', () => {
  const drawing = doc('a')
  const h = new History(drawing)
  assert.equal(h.add(drawing), false)
  assert.throws(() => h.add(doc('b')))
  const initial = h.snapshot()
  drawing.name = 'rename'
  h.add(drawing)
  assert.equal(h.items.size, 1)
  drawing.layers[0].items[0].d = 'M10 10'
  h.add(drawing)
  assert.equal(h.items.size, 2)
  const earlier = h.step(-1)
  assert.equal(earlier.layers[0].items[0].d, 'M0 0')
  earlier.name = 'another edit'
  h.add(earlier)
  h.rename('new name')
  assert.equal(initial.records.length, 1)
  assert.equal(initial.records[0].frame.name, undefined)
  assert.equal(h.step(1), undefined)
  assert.equal(h.items.size, 1)
})
