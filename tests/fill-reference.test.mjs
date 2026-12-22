import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveFillReference } from '../src/scene/fill-reference.js'

const make = (id, props = {}) => ({ id, role: 'custom', visible: true, opacity: 1, ...props })
const ink = make('a', { name: '외곽', role: 'ink', locked: true })
const paint = make('b', { name: '선화', role: 'fill' })
const layers = [
  ink,
  paint,
  make('c', { clip: true }),
  make('d', { visible: false }),
  make('e', { opacity: 0 }),
]
const resolve = (mode, ids = [], stack = layers) =>
  resolveFillReference(stack, paint, { mode, ids: new Set(ids) })

test('fill boundaries respect visibility and clipping, but allow locked references', () => {
  assert.deepEqual(resolve('all').sources, [ink, paint])
  assert.deepEqual(resolve('current').sources, [paint])
  assert.deepEqual(resolve('ink').sources, [ink])
  assert.deepEqual(resolve('custom', ['a', 'c', 'd', 'e']).sources, [ink])
})

test('custom references follow IDs after changes in order, name and visibility', () => {
  const renamed = { ...ink, name: '선 1' }
  assert.deepEqual(resolve('custom', ['a', 'b'], [paint, renamed]).sources, [paint, renamed])
  assert.deepEqual(resolve('custom', ['a'], [paint, { ...renamed, visible: false }]).sources, [])
  assert.deepEqual(resolve('custom', ['a'], [paint, renamed]).sources, [renamed])
})

test('empty, deleted or unavailable references never fall back to all layers', () => {
  for (const result of [
    resolve('custom'),
    resolve('custom', ['missing']),
    resolve('custom', ['d']),
    resolve('ink', [], [paint]),
  ]) {
    assert.deepEqual(result.sources, [])
    assert.ok(result.warning)
  }
})
