import test from 'node:test'
import assert from 'node:assert/strict'
import { placement, validSize } from '../src/shared/dimensions.js'

test('centered placement retains fractions when fitting or cropping', () => {
  const from = { width: 800, height: 600 }
  const to = { width: 601, height: 300 }
  assert.deepEqual(placement(from, to), { scale: 0.5, x: 100.5, y: 0 })
  assert.deepEqual(placement(from, to, 'canvas'), { scale: 1, x: -99.5, y: -150 })
  assert.deepEqual(placement(from, { width: 200, height: 600 }, 'canvas'), { scale: 1, x: -300, y: 0 })
})

test('both canvas dimensions must be integers from 1 through 4096', () => {
  assert.ok(validSize({ width: 1, height: 4096 }))
  assert.ok(validSize({ width: 4096, height: 1 }))
  for (const side of [0, -1, 640.5, NaN, 4097, '800', null, undefined]) {
    assert.equal(validSize({ width: side, height: 480 }), false)
    assert.equal(validSize({ width: 320, height: side }), false)
  }
})
