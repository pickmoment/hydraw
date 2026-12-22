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
  assert.equal(h.step(1), undefined)
  assert.equal(h.items.size, 1)
})

test('project export isolates the current drawing and preserves the undo cursor', () => {
  const h = new History(doc('first'))
  const second = doc('second')
  h.add(second)
  second.layers[0].items[0].d = 'M20 20'
  h.add(second)
  h.step(-1)
  const exported = JSON.parse(JSON.stringify(h.current().snapshot()))
  const loaded = new History(null, exported)
  assert.equal(loaded.index, 0)
  assert.equal(loaded.get().docId, 'second')
  assert.equal(loaded.step(-1), undefined)
  assert.deepEqual(loaded.step(1), second)
  assert.ok(exported.items.every(([, item]) => item.id === 'second-stroke'))
})
