import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { vectorize } from '../src/io/vectorize.js'

paper.setup([1200, 900])
function image(width, height, pixel) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) data.set(pixel(i % width, Math.floor(i / width)), i * 4)
  return { data, width, height }
}
const red = [240, 18, 24, 255]
const blue = [0, 0, 255, 255]

test('tiny pixel art keeps exact corners, counter shapes, diagonal islands and partial alpha', () => {
  const rows = ['###..', '###..', '#.#..', '###..', '...#.']
  const source = image(5, 5, (x, y) => (rows[y][x] === '#' ? [16, 32, 48, 128] : []))
  const items = vectorize(source)
  assert.equal(items.length, 2)
  const paths = items.map((item) => {
    assert.equal(item.fill, '#102030')
    assert.equal(item.opacity, 128 / 255)
    return new paper.CompoundPath({ pathData: item.d, fillRule: item.rule, insert: false })
  })
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 5; x++)
      assert.equal(
        paths.some((path) => path.contains([x + 0.5, y + 0.5])),
        rows[y][x] === '#',
      )
  assert.equal(Math.abs(paths[0].area), 11)
})

test('small areas merge only across painted neighbors and colors stay within the limit', () => {
  const source = image(60, 40, (x, y) => {
    if (x === 30) return []
    if (x === 8 && y === 8) return blue
    return red
  })
  assert.equal(vectorize(source).length, 3)
  assert.deepEqual(
    vectorize(source, 12, 2).map((i) => i.fill),
    ['#f01218', '#f01218'],
  )
  const gradient = image(256, 80, (x, y) => [x, y, 255 - x, 255])
  const colors = new Set(vectorize(gradient, 4).map((i) => i.fill))
  assert.equal(colors.size, 4)
  assert.deepEqual(vectorize(image(4, 4, () => [])), [])
})

test('curved outlines retain a transparent center with a manageable number of anchors', () => {
  const source = image(320, 320, (x, y) => {
    const r = Math.hypot(x - 160, y - 160)
    return r < 145 && r > 90 ? red : []
  })
  const items = vectorize(source)
  assert.equal(items.length, 1)
  const path = new paper.CompoundPath({ pathData: items[0].d, fillRule: items[0].rule, insert: false })
  assert.equal(path.children.length, 2)
  assert.ok(path.children.every((c) => c.closed && c.segments.length < 95))
  assert.ok(path.contains([160, 30]))
  assert.ok(!path.contains([160, 160]))
  assert.ok(!path.contains([1, 1]))
})

test('a fragmented input keeps the shape count bounded', () => {
  const items = vectorize(image(64, 64, (x, y) => (x % 2 && y % 2 ? blue : [])))
  assert.equal(items.length, 512)
})

test('high precision palettes retain close shades and cap colors at 256', () => {
  const source = image(256, 3, (x) => [x, x, x, 255])
  for (const limit of [32, 64, 128, 256, 500]) {
    const shades = vectorize(source, limit)
    assert.equal(new Set(shades.map((s) => s.fill)).size, Math.min(256, limit))
  }
})

test('all shape budgets distribute equally sized islands across the full image', () => {
  const source = image(300, 200, (x, y) => (x % 2 && y % 2 ? blue : []))
  for (const max of [512, 2000, 5000, 10000, 20000]) {
    const shapes = vectorize(source, 256, 1, max)
    assert.equal(shapes.length, Math.min(10000, max))
    assert.match(shapes.at(-1).d, /V200/)
  }
})
