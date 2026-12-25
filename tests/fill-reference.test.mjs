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
  resolveFillReference({ layers: stack }, paint, { mode, ids: new Set(ids) }, 'both')

test('fill boundary chooses sketch paths and drawing layers independently', () => {
  const dividers = ['M10 10H60V60H10Z']
  const doc = { layers: [{ ...ink, dividers }, paint] }
  const scope = { mode: 'custom', ids: new Set([ink.id]) }
  const both = resolveFillReference(doc, paint, scope, 'both')
  assert.deepEqual(both.sources, [doc.layers[0]])
  assert.deepEqual(both.dividers, dividers)
  const art = resolveFillReference(doc, paint, scope, 'art')
  assert.deepEqual(art.sources, [doc.layers[0]])
  assert.equal(art.dividers, undefined)
  const empty = { mode: 'custom', ids: new Set() }
  const sketch = resolveFillReference(doc, paint, scope, 'sketch')
  assert.deepEqual(sketch.sources, [])
  assert.deepEqual(sketch.dividers, dividers)
  assert.equal(sketch.warning, '')
  assert.ok(resolveFillReference({ layers }, paint, scope, 'sketch').warning)
  assert.ok(resolveFillReference(doc, paint, empty, 'both').warning)
  assert.ok(resolveFillReference(doc, paint, empty, 'sketch').warning)
  assert.ok(resolveFillReference(doc, paint, { mode: 'current' }, 'sketch').warning)
})

test('fill boundaries respect visibility and clipping, but allow locked references', () => {
  assert.deepEqual(resolve('all').sources, [ink, paint])
  assert.deepEqual(resolve('current').sources, [paint])
  assert.deepEqual(resolve('ink').sources, [])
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
