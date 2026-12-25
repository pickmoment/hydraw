import test from 'node:test'
import assert from 'node:assert/strict'
import { crc32 } from 'node:zlib'
import { comicMovie } from '../src/comic/publish-movie.js'
import { imagePdf, imageZip, pageWarnings, planStrips } from '../src/comic/publish-output.js'

function page(height, items = [], gap = 70) {
  return { height, gap, panels: [{ x: 0, y: 0, w: 1080, h: height, items }] }
}

test('vertical strips keep all rows, prefer gutters and exclude trailing gap', () => {
  const story = [page(400), page(480), page(800)]
  assert.deepEqual(planStrips(story, 500), [
    { height: 470, pieces: [{ index: 0, sy: 0, dy: 0, height: 400 }] },
    { height: 500, pieces: [{ index: 1, sy: 0, dy: 0, height: 480 }] },
    { height: 500, pieces: [{ index: 2, sy: 0, dy: 50, height: 450 }] },
    { height: 350, pieces: [{ index: 2, sy: 450, dy: 0, height: 350 }] },
  ])
  assert.deepEqual(
    planStrips(story, 2048)[0].pieces.map((p) => p.dy),
    [0, 470, 1020],
  )
  assert.throws(() => planStrips(story, 0), RangeError)
})

test('movie reveals every panel in order and holds finished pages at the selected speed', () => {
  const first = page(1000, [{}, {}])
  first.panels.push({ items: [{}] })
  const book = { width: 1200, pages: [first, page(2400, [])] }
  const full = comicMovie(book, [{ index: 0 }, { index: 1 }], 1)
  assert.equal(full.width, 960)
  assert.equal(full.height, 1920)
  assert.deepEqual(full.frameAt(0), { index: 0, visible: 0 })
  assert.deepEqual(full.frameAt(650), { index: 0, visible: 2 })
  assert.deepEqual(full.frameAt(2200), { index: 0, visible: 3 })
  assert.deepEqual(full.frameAt(full.duration), { index: 1, visible: 0 })
  const double = comicMovie(book, [{ index: 0 }, { index: 1 }], 2)
  assert.equal(double.duration, full.duration / 2)
  assert.deepEqual(double.frameAt(325), full.frameAt(650))
})

test('strip cuts avoid overlapping dialogue even where the artwork fills the panel', () => {
  const story = [
    page(1200, [
      { type: 'actor', y: 0, h: 1200 },
      { type: 'bubble', y: 300, h: 125 },
      { type: 'sound', y: 400, h: 200 },
    ]),
  ]
  const strips = planStrips(story, 500)
  assert.equal(strips[0].height, 296)
  assert.equal(
    strips.reduce((s, p) => s + p.height, 0),
    1200,
  )
  assert.ok(strips.every((s) => s.height <= 500))
})

test('phone checks distinguish intentional panel bleed from page cropping and diagonal clipping', () => {
  const text = { type: 'bubble', x: 10, y: 100, w: 200, h: 100, fontSize: 36 }
  const pages = [
    page(500, [text]),
    page(500, [{ ...text, fontSize: 30 }]),
    page(500, [{ ...text, x: -120, overflow: true }]),
    page(500, [{ ...text, overflow: true }]),
    page(500, [text]),
  ]
  for (const i of [3, 4])
    pages[i].panels[0].shape = [
      [0, 0],
      [1, 0],
      [1, 1],
    ]
  assert.deepEqual(pageWarnings({ width: 1080, pages }), { small: [2], cropped: [3, 5] })
})

const images = [1, 2].map((i) => ({
  name: '웹툰-' + i + '.jpg',
  blob: new Blob([new Uint8Array([255, 216, i, 255, 217])]),
  width: 800,
  height: 1000 * i,
}))
test('archive entries retain UTF-8 filenames, data offsets and CRC-32', async () => {
  const blob = await imageZip(images)
  const data = Buffer.from(await blob.arrayBuffer())
  const footer = data.length - 22
  assert.equal(data.readUInt32LE(footer), 0x06054b50)
  assert.equal(data.readUInt16LE(footer + 10), 2)
  let row = data.readUInt32LE(footer + 16)
  for (const image of images) {
    assert.equal(data.readUInt32LE(row), 0x02014b50)
    const offset = data.readUInt32LE(row + 42)
    assert.equal(data.readUInt32LE(offset), 0x04034b50)
    assert.equal(data.readUInt16LE(offset + 6), 2048)
    const n = data.readUInt16LE(row + 28)
    assert.equal(data.toString('utf8', row + 46, row + 46 + n), image.name)
    const bytes = data.subarray(offset + 30 + n, offset + 30 + n + image.blob.size)
    assert.deepEqual(bytes, Buffer.from(await image.blob.arrayBuffer()))
    assert.equal(data.readUInt32LE(row + 16), crc32(bytes))
    row += 46 + n
  }
  assert.equal(row, footer)
})

test('PDF uses byte offsets for the page tree and individual images', async () => {
  const pdf = Buffer.from(await imagePdf(images).arrayBuffer()).toString('latin1')
  assert.match(pdf, /\/Kids \[3 0 R 6 0 R\] \/Count 2/)
  assert.match(pdf, /\/MediaBox \[0 0 800 2000\]/)
  const xref = Number(pdf.split('startxref\n')[1].split('\n')[0])
  assert.equal(pdf.slice(xref, xref + 4), 'xref')
  for (const [i, row] of pdf.slice(xref).split('\n').slice(3, 11).entries()) {
    const offset = Number(row.slice(0, 10))
    assert.ok(pdf.slice(offset).startsWith(i + 1 + ' 0 obj\n'))
  }
})
