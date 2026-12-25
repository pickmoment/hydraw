import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { contourLabels } from '../src/io/bitmap-contours.js'
import { sharedEdges } from '../src/io/bitmap-sketch.js'
import { dividerEdges } from '../src/geometry/dividers.js'
import { flood } from '../src/geometry/fill.js'

paper.setup([1200, 900])

function contours(pixel, sensitivity, minArea) {
  const width = 64,
    height = 48
  const data = new Uint8ClampedArray(width * height * 4)
  const foreground = new Uint8Array(width * height)
  for (let i = 0; i < foreground.length; i++) {
    const color = pixel(i % width, Math.floor(i / width))
    if (!color) continue
    foreground[i] = 1
    data.set([...color, 255], 4 * i)
  }
  const labels = contourLabels({ width, height, data }, foreground, sensitivity, minArea)
  return sharedEdges(labels, width, height)
}

test('major contours split similar-brightness colors once and close both faces for fill', () => {
  const paths = contours((x, y) => {
    if (x < 4 || x >= 60 || y < 4 || y >= 44) return
    // Both colors have a luminance of about 76 on a 0–255 scale.
    return x < 32 ? [255, 0, 0] : [0, 130, 0]
  })
  assert.equal(paths.length, 3)
  const edges = dividerEdges(paths, 64, 48, 0)
  for (const x of [16, 48]) {
    const area = flood(null, 64, 48, 24 * 64 + x, edges)
    assert.equal(area.size, 28 * 40)
  }
  assert.equal(flood(null, 64, 48, 0, edges), null)
})

test('gradual shading, texture and isolated flecks do not generate extra contours', () => {
  const paths = contours((x, y) => {
    if (x < 4 || x >= 60 || y < 4 || y >= 44) return
    if (x % 11 === 0 && y % 11 === 0) return [0, 255, 0]
    const v = 4 * x + ((x * y) % 11)
    return [v, v, v]
  })
  assert.deepEqual(paths, ['M4 4L60 4L60 44L4 44Z'])
  assert.deepEqual(
    contours(() => [90, 90, 90]),
    [],
  )
  assert.deepEqual(
    contours(() => null),
    [],
  )
})

test('sensitivity reveals subtler seams and minArea suppresses small interiors', () => {
  const seam = (x) => (x < 32 ? [95, 95, 95] : [115, 115, 115])
  assert.deepEqual(contours(seam, 10), [])
  assert.equal(contours(seam, 90).length, 3)
  const spot = (x, y) => {
    if (x < 4 || x >= 60 || y < 4 || y >= 44) return
    return x >= 30 && x < 35 && y >= 20 && y < 25 ? [0, 0, 0] : [255, 255, 255]
  }
  assert.equal(contours(spot).length, 2)
  assert.equal(contours(spot, 50, 26).length, 1)
})

test('antialiased transition pixels do not form a third face or bridge transparent gaps', () => {
  const paths = contours((x, y) => {
    if (y === 24) return
    const v = x < 32 ? 10 : x === 32 ? 120 : 230
    return [v, v, v]
  })
  assert.equal(paths.length, 6)
})

test('a textured patch does not subdivide a shaded object into tiles', () => {
  const paths = contours(
    (x, y) => {
      if (x < 4 || x >= 60 || y < 4 || y >= 44) return
      if (x >= 15 && x < 45 && y >= 10 && y < 35) {
        const light = (Math.floor(x / 5) + Math.floor(y / 5)) % 2
        return light ? [190, 160, 140] : [100, 90, 70]
      }
      return [30 + x, 20 + x, 10]
    },
    50,
    12,
  )
  assert.deepEqual(paths, ['M4 4L60 4L60 44L4 44Z'])
})
