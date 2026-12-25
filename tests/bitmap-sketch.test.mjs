import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { convertBitmap, vectorize } from '../src/io/vectorize.js'
import { dividerEdges } from '../src/geometry/dividers.js'
import { flood } from '../src/geometry/fill.js'

paper.setup([1200, 900])

function image(width, height, pixel) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) data.set(pixel(i % width, Math.floor(i / width)), i * 4)
  return { width, height, data }
}

const black = [0, 0, 0, 255]
const white = [255, 255, 255, 255]
const palette = [[], black, white, [128, 128, 128, 128]]
const grid = (rows) => image(rows[0].length, rows.length, (x, y) => palette[rows[y][x]])

test('color guides share one copy of each interface and terminate at exact junctions', () => {
  const pixels = grid(['111222', '111222', '111333', '111333'])
  const { shapes, dividers } = convertBitmap({ pixels, mode: 'both' })
  assert.deepEqual(shapes, vectorize(pixels))
  assert.deepEqual(convertBitmap({ pixels }), shapes)
  assert.deepEqual(convertBitmap({ pixels, mode: 'shapes' }), shapes)
  assert.deepEqual(convertBitmap({ pixels, mode: 'sketch' }), { dividers })
  assert.equal(dividers.length, 6)
  assert.deepEqual(
    dividers.filter((d) => d.includes('3 2')),
    ['M3 0L3 2', 'M3 2L6 2', 'M3 2L3 4'],
  )
})

test('simplified guides preserve every pixel connection in the fill tool', () => {
  for (const rows of [
    ['111222', '111222', '111333', '111333'],
    ['11111', '10001', '10201', '10001', '11111'],
    ['1000', '0100', '0010', '0001'],
    ['1112', '1122', '1222', '2222'],
    ['111111', '222222', '333333'],
    ['121', '212', '121'],
    // Longer than one simplification batch, with different staircase slopes.
    Array.from({ length: 300 }, (_, y) =>
      Array.from({ length: 300 }, (_, x) => (x < y ? '1' : x * 2 < y + 300 ? '2' : '3')).join(''),
    ),
  ]) {
    const pixels = grid(rows)
    const { dividers } = convertBitmap({ pixels, mode: 'sketch' })
    const w = pixels.width + 4,
      h = pixels.height + 4
    const edges = dividerEdges(dividers, w, h, 2)
    const at = (x, y) => rows[y - 2]?.[x - 2] ?? '0'
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const here = at(x, y)
        const expected =
          (here !== at(x - 1, y) ? 1 : 0) |
          (here !== at(x + 1, y) ? 2 : 0) |
          (here !== at(x, y - 1) ? 4 : 0) |
          (here !== at(x, y + 1) ? 8 : 0)
        assert.equal(edges[y * w + x], expected)
      }
    }
  }
})

test('guides and filled shapes use the same color and speckle limits', () => {
  const pixels = grid(['111', '121', '111'])
  assert.equal(convertBitmap({ pixels, mode: 'sketch' }).dividers.length, 2)
  for (const options of [{ colors: 1 }, { minArea: 2 }, { regions: 1 }]) {
    const result = convertBitmap({ pixels, mode: 'both', ...options })
    assert.equal(result.shapes.length, 1)
    assert.deepEqual(result.dividers, ['M0 0L3 0L3 3L0 3Z'])
  }
  assert.deepEqual(convertBitmap({ pixels: grid(['000']), mode: 'both' }), { dividers: [], shapes: [] })
})

test('major contours ignore tiny paper-colored flecks but keep holes and strong internal boundaries', () => {
  const pixels = image(80, 60, (x, y) => {
    if (x < 10 || x >= 70 || y < 10 || y >= 50) return white
    if (x === 20 && y === 20) return white
    if (x === 60 && y === 20) return [255, 255, 255, 0]
    if (x >= 30 && x < 50 && y >= 20 && y < 40) return [200, 20, 20, 255]
    return black
  })
  const { dividers } = convertBitmap({ pixels, mode: 'contours', minArea: 8 })
  const edges = dividerEdges(dividers, 80, 60, 0)
  const outer = flood(null, 80, 60, 20 * 80 + 20, edges)
  const inner = flood(null, 80, 60, 30 * 80 + 40, edges)
  assert.equal(outer.size + inner.size, 60 * 40 - 1)
  // Growing the interiors back to the seam can round the four corners.
  assert.ok(Math.abs(inner.size - 20 * 20) <= 4)
  assert.equal(flood(null, 80, 60, 20 * 80 + 60, edges).size, 1)
  assert.deepEqual(convertBitmap({ pixels, mode: 'outline', minArea: 8 }).dividers, [
    'M10 10L70 10L70 50L10 50Z',
  ])
})

test('contour sensitivity controls both the background cutoff and the interior contrast', () => {
  const pixels = image(80, 60, (x, y) => {
    if (x < 10 || x >= 70 || y < 10 || y >= 50) return white
    if (x < 20) return [235, 235, 235, 255]
    return x < 45 ? black : [20, 20, 20, 255]
  })
  const lines = (mode, sensitivity) => convertBitmap({ pixels, mode, sensitivity }).dividers
  assert.deepEqual(lines('contours', 10), ['M20 10L70 10L70 50L20 50Z'])
  assert.equal(lines('contours', 95).length, 6)
  assert.deepEqual(lines('outline', 10), ['M20 10L70 10L70 50L20 50Z'])
  assert.deepEqual(lines('outline', 95), ['M10 10L70 10L70 50L10 50Z'])
})

function scan(ink) {
  const pixels = image(21, 21, (x, y) => (ink(x, y) ? black : white))
  return convertBitmap({ pixels, mode: 'ink' }).dividers
}

test('ink thins thick strokes to one line, keeps crossings and closes loops for fill', () => {
  const bar = (n) => n >= 9 && n <= 11
  assert.deepEqual(
    scan((x, y) => bar(y)),
    ['M1.5 10.5L19.5 10.5'],
  )
  const cross = scan((x, y) => bar(x) || bar(y))
  assert.equal(cross.length, 4)
  assert.ok(cross.every((d) => d.includes('10.5 10.5')))
  const ring = scan((x, y) => {
    const radius = Math.max(Math.abs(x - 10), Math.abs(y - 10))
    return radius >= 6 && radius <= 8
  })
  assert.equal(ring.length, 1)
  assert.match(ring[0], /Z$/)
  const edges = dividerEdges(ring, 21, 21, 0)
  assert.ok(flood(null, 21, 21, 10 * 21 + 10, edges))
  assert.equal(flood(null, 21, 21, 22, edges), null)
})

test('ink cleanup removes dust and tiny spurs without bridging gaps or breaking diagonals', () => {
  assert.deepEqual(
    scan((x, y) => x === y),
    ['M0.5 0.5L20.5 20.5'],
  )
  const lines = scan(
    (x, y) => (y === 10 && x !== 12) || (x === 5 && y >= 8 && y < 10) || (x <= 1 && y === 1),
  )
  assert.deepEqual(lines, ['M0.5 10.5L11.5 10.5', 'M13.5 10.5L20.5 10.5'])
})

test('ink threshold composites transparent and translucent pixels on white', () => {
  const pixels = image(9, 9, (x, y) => {
    if (y === 1) return [0, 0, 0, 0]
    if (y === 3) return [0, 0, 0, 100]
    if (y === 5) return [110, 110, 110, 255]
    if (y === 7) return black
    return white
  })
  const count = (threshold) => convertBitmap({ pixels, mode: 'ink', threshold }).dividers.length
  assert.equal(count(0), 1)
  assert.equal(count(110), 2)
  assert.equal(count(154), 2)
  assert.equal(count(155), 3)
  assert.equal(count(255), 3)
  assert.deepEqual(convertBitmap({ pixels, mode: 'ink', minArea: 10 }), { dividers: [] })
})

test('overly dense scans fail as a whole instead of returning broken boundaries', () => {
  // One connected color with independent transparent holes bypasses region limits.
  const pixels = image(370, 370, (x, y) => (x % 2 && y % 2 ? [] : black))
  assert.throws(() => convertBitmap({ pixels, mode: 'sketch' }), RangeError)
})
