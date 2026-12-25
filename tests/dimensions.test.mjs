import test from 'node:test'
import assert from 'node:assert/strict'
import { placement, validSize } from '../src/shared/dimensions.js'

test('canvas bounds and centered placement retain fractions', () => {
  const from = { width: 800, height: 600 }
  const to = { width: 601, height: 300 }
  assert.deepEqual(placement(from, to), { scale: 0.5, x: 100.5, y: 0 })
  assert.deepEqual(placement(from, to, 'canvas'), { scale: 1, x: -99.5, y: -150 })
  assert.ok(validSize({ width: 1, height: 4096 }))
  for (const width of [0, -1, 1.1, NaN, 4097, '800', null, undefined])
    assert.equal(validSize({ width, height: 300 }), false)
})
