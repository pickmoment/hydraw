import { test } from 'node:test'
import assert from 'node:assert/strict'
import { duplicateLayers, moveLayer } from '../src/ui/panels/layer-operations.js'

test('duplicated layers preserve internal groups and detach incomplete groups', () => {
  const lower = {
    id: 'lower',
    role: 'ink',
    name: '선화',
    items: [
      { id: 'first', groups: ['inner', 'cross'] },
      { id: 'second', groups: ['inner', 'cross'] },
    ],
  }
  const upper = {
    id: 'upper',
    role: 'fill',
    name: '면 채색',
    items: [{ id: 'third', groups: ['cross'] }],
  }
  const doc = { layers: [lower, upper] }
  const [one] = duplicateLayers(doc, new Set(['lower']))
  assert.notEqual(one.id, lower.id)
  assert.equal(one.role, 'custom')
  assert.equal(one.name, '선화 복사본')
  assert.deepEqual(doc.layers, [lower, one, upper])
  assert.deepEqual(lower.items[0].groups, ['inner', 'cross'])
  assert.equal(one.items[0].groups.length, 1)
  assert.deepEqual(one.items[0].groups, one.items[1].groups)
  assert.notEqual(one.items[0].groups[0], 'inner')

  const [a, b] = duplicateLayers(doc, new Set(['lower', 'upper']))
  assert.equal(new Set(doc.layers.flatMap((layer) => layer.items.map(({ id }) => id))).size, 8)
  assert.equal(a.items[0].groups.length, 2)
  assert.notEqual(a.items[0].groups[1], 'cross')
  assert.deepEqual(b.items[0].groups, [a.items[0].groups[1]])
})

test('layer reorder treats the list top as the front of the artwork', () => {
  const layers = ['a', 'b', 'c'].map((id) => ({ id }))
  const ids = () => layers.map(({ id }) => id)
  assert.equal(moveLayer(layers, 'a', 'b', false), false)
  assert.equal(moveLayer(layers, 'a', 'c', true), true)
  assert.deepEqual(ids(), ['b', 'c', 'a'])
  assert.equal(moveLayer(layers, 'a', 'b', false), true)
  assert.deepEqual(ids(), ['a', 'b', 'c'])
  assert.equal(moveLayer(layers, 'missing', 'c', false), false)
})
