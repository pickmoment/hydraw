import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { foregroundMask, outlineMask } from '../src/io/bitmap-outline.js'
import { sharedEdges } from '../src/io/bitmap-sketch.js'
import { convertBitmap } from '../src/io/vectorize.js'
import { dividerEdges } from '../src/geometry/dividers.js'
import { flood } from '../src/geometry/fill.js'

paper.setup([1200, 900])

function image(width, height, pixel) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) data.set(pixel(i % width, Math.floor(i / width)), i * 4)
  return { width, height, data }
}

test('transparent and solid blank images produce no frame, regardless of hidden RGB', () => {
  for (const pixel of [
    (x, y) => [x * 9, y * 40, 255, 0],
    () => [255, 255, 255, 255],
    () => [32, 10, 60, 112],
  ]) {
    const mask = outlineMask(image(15, 7, pixel), 100)
    assert.deepEqual(mask, new Uint8Array(105))
    assert.deepEqual(sharedEdges(mask, 15, 7), [])
  }
})

test('a translucent ring and a separate white subject become two independently fillable silhouettes', () => {
  const pixels = image(13, 9, (x, y) => {
    if (Math.max(Math.abs(x - 4), Math.abs(y - 4)) === 2) return [0, 10, x * 40, 120]
    if (x >= 9 && x <= 10 && y >= 3 && y <= 4) return [255, 255, 255, 120]
    if (x === 11 && y === 7) return [0, 0, 0, 120]
    return [255, 0, y * 30, 0]
  })
  const raw = foregroundMask(pixels)
  assert.equal(raw[4 * 13 + 4], 0)
  assert.equal(raw[7 * 13 + 11], 1)
  const { dividers: paths } = convertBitmap({ pixels, mode: 'outline', minArea: 4 })
  assert.equal(paths.length, 2)
  const edges = dividerEdges(paths, 13, 9, 0)
  assert.equal(flood(null, 13, 9, 4 * 13 + 4, edges).size, 25)
  assert.equal(flood(null, 13, 9, 3 * 13 + 9, edges).size, 4)
  assert.equal(flood(null, 13, 9, 4 * 13 + 8, edges), null)
  assert.equal(
    outlineMask(pixels, 50, 25).reduce((sum, value) => sum + value, 0),
    25,
  )
})

test('shaded paper stays outside even when a subject covers a corner and one margin has a clear pixel', () => {
  const pixels = image(21, 11, (x, y) => {
    if (x < 5 && y < 4) return [0, 100, 60, 255]
    if (x === 20 && y === 10) return [255, 0, 0, 0]
    return [40 + x, 22 + y, 25 + x + y, 255]
  })
  for (const detail of [50, 100]) {
    const mask = outlineMask(pixels, detail)
    assert.deepEqual(sharedEdges(mask, 21, 11), ['M0 0L5 0L5 4L0 4Z'])
  }
})

test('only enclosed holes are filled, preserving a one-pixel channel to the outside', () => {
  const pixels = image(9, 7, (x, y) => {
    const wall =
      x > 0 &&
      x < 8 &&
      y > 0 &&
      y < 6 &&
      (y === 5 || x === 1 || x === 4 || x === 7 || (y === 1 && x !== 5))
    return wall ? [80, 70, 0, 255] : [255, 255, 255, 255]
  })
  assert.equal(foregroundMask(pixels)[3 * 9 + 2], 0)
  const mask = outlineMask(pixels)
  assert.equal(mask[3 * 9 + 2], 1)
  assert.equal(mask[3 * 9 + 6], 0)
  assert.equal(sharedEdges(mask, 9, 7).length, 1)
})

test('higher sensitivity includes faint edges on both opaque and translucent backgrounds', () => {
  for (const pixels of [
    image(9, 7, (x, y) => {
      const d = Math.max(Math.abs(x - 4), Math.abs(y - 3))
      return [0, 0, 0, d < 2 ? 255 : d === 2 ? 64 : 24]
    }),
    image(9, 7, (x, y) => {
      const d = Math.max(Math.abs(x - 4), Math.abs(y - 3))
      const v = d < 2 ? 0 : d === 2 ? 233 : 255
      return [v, v, v, 255]
    }),
  ]) {
    assert.deepEqual(sharedEdges(outlineMask(pixels), 9, 7), ['M3 2L6 2L6 5L3 5Z'])
    assert.deepEqual(sharedEdges(outlineMask(pixels, 100), 9, 7), ['M2 1L7 1L7 6L2 6Z'])
  }
})
