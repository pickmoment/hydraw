import test from 'node:test'
import assert from 'node:assert/strict'
import { connectedGlyphContours } from '../src/geometry/glyph.js'

test('overlapping strokes form one connected component even across a chain', () => {
  const d = 'M0 0H4V10H0ZM3 4H9V6H3ZM8 0H10V10H8ZM13 0H17V10H13Z'
  assert.deepEqual(connectedGlyphContours(d, { x: 1, y: 2 }), new Set([0, 1, 2]))
  assert.deepEqual(connectedGlyphContours(d, { x: 15, y: 3 }), new Set([3]))
})

test('a hole follows its outer path while a nested island stays independent', () => {
  const d = 'M2 2V8H8V2ZM4 4H6V6H4ZM0 0H10V10H0Z'
  assert.deepEqual(connectedGlyphContours(d, { x: 1, y: 1 }), new Set([0, 2]))
  assert.deepEqual(connectedGlyphContours(d, { x: 5, y: 5 }), new Set([1]))
})
