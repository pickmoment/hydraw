import test from 'node:test'
import assert from 'node:assert/strict'
import { createOil } from '../src/watercolor/oil.js'

const brush = {
  tip: 'oilRound',
  size: 44,
  thickness: 0.78,
  light: 315,
  color: '#2868ac',
  seed: 35,
  load: 1,
  water: 0.8,
}
const point = (x = 64, y = 48, p = 1) => ({ x, y, p, time: x })

// Canvas double including the lossless pixel round trip for relief maps.
// Return the scratch canvas itself in place of encoding and decoding the PNG.
function paper(width = 229, height = 105) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  const ctx = {
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData(x, y, w, h) {
      const img = this.createImageData(w, h)
      for (let i = 0; i < h && i + y < height; i++) {
        const start = ((i + y) * width + x) * 4
        img.data.set(pixels.subarray(start, start + 4 * Math.min(w, width - x)), i * w * 4)
      }
      return img
    },
    putImageData(img, x, y) {
      for (let i = 0; i < img.height && i + y < height; i++) {
        const start = i * img.width * 4
        pixels.set(
          img.data.subarray(start, start + Math.min(img.width, width - x) * 4),
          ((i + y) * width + x) * 4,
        )
      }
    },
  }
  const ownerDocument = {
    createElement() {
      return {
        createImageData: ctx.createImageData,
        getContext() {
          return this
        },
        getImageData() {
          return this.image
        },
        putImageData(image) {
          this.image = image
        },
        drawImage(source) {
          this.image = source.image
        },
        toDataURL() {
          return this
        },
      }
    },
  }
  const oil = createOil({ ownerDocument, width, height, getContext: () => ctx })
  const stroke = (options = {}, a = point(), b, onTile) => {
    oil.begin({ ...brush, ...options }, a)
    if (b) oil.move(b)
    return oil.end(onTile)
  }
  return {
    oil,
    stroke,
    pixels,
    area: () => pixels.filter((v, i) => i % 4 === 3 && v > 0).length,
    pixel: (x = 64, y = 48) => ctx.getImageData(x, y, 1, 1).data,
  }
}

test('oil relief relights reversibly, including across saved tile boundaries', () => {
  const { stroke, oil, pixels } = paper()
  const changed = new Set()
  stroke({}, point(2), point(228), (x, y) => changed.add(x + ',' + y))
  assert.ok(changed.has('0,0') && changed.has('192,0'))
  const original = pixels.slice()
  const copy = paper()
  copy.pixels.set(original)
  for (const x of [0, 192]) {
    const width = Math.min(192, 229 - x)
    const image = oil.saveTile(x, 0, width, 105)
    assert.equal(image.width, 2 * width)
    copy.oil.restoreTile(x, 0, image)
  }
  oil.relight(135, (x, y) => assert.ok(changed.has(x + ',' + y)))
  assert.notDeepEqual(pixels, original)
  copy.oil.relight(135)
  assert.deepEqual(copy.pixels, pixels)
  oil.relight(315)
  assert.deepEqual(pixels, original)
  copy.oil.relight(315)
  for (const target of [oil, copy.oil]) {
    target.begin({ ...brush, color: '#f6cb38' }, point(191))
    target.end()
  }
  assert.deepEqual(pixels, copy.pixels)
})

test('paint sticks to canvas tooth when thin, rises with thickness and responds to pressure', () => {
  const dab = (options, pressure) => {
    const sheet = paper()
    sheet.stroke(options, point(64, 48, pressure))
    return sheet
  }
  const round = dab({})
  assert.ok(round.area() > dab({ tip: 'oilFlat' }).area())
  assert.ok(round.area() > dab({}, 0.3).area())
  const contrast = (sheet) => {
    const before = sheet.pixels.slice()
    sheet.oil.relight(135)
    return before.reduce((sum, c, i) => sum + Math.abs(sheet.pixels[i] - c), 0)
  }
  assert.ok(contrast(round) > contrast(dab({ thickness: 0.02 })) * 3)
  const thin = dab({ thickness: 0.04, load: 0.5 })
  const alpha = new Set(Array.from({ length: 18 }, (_, i) => thin.pixel(55 + i)[3]))
  assert.ok(alpha.size > 5)
  assert.ok(paper().stroke({}, point(12), point(204)) < paper().stroke())
})

test('wet pigment mixes, a clean knife carries it, and scraping removes the ridge', () => {
  function yellow() {
    const sheet = paper()
    sheet.stroke({ tip: 'tube', color: '#f6cb38' })
    return sheet
  }
  const wet = yellow(),
    dry = yellow()
  dry.oil.dry()
  wet.stroke()
  dry.stroke()
  assert.ok(wet.pixel()[1] > dry.pixel()[1])
  const sheet = yellow()
  sheet.stroke({ tip: 'knife', load: 0 }, point(), point(114))
  const [r, , b, a] = sheet.pixel(91)
  assert.ok(a > 0 && r > b)
  // A clean blade cannot introduce color from the palette.
  const alternate = yellow()
  alternate.stroke({ tip: 'knife', load: 0, color: '#cc0012' }, point(), point(114))
  assert.deepEqual(sheet.pixels, alternate.pixels)
  sheet.stroke({ tip: 'scrape' })
  assert.ok(sheet.pixel()[3] < 100)
  const blank = paper()
  blank.stroke({ tip: 'scrape' })
  blank.stroke({ tip: 'knife', load: 0 })
  assert.equal(blank.area(), 0)
})

test('oil cancellation, tape and overpainting preserve unaffected pixels and relief', () => {
  const { stroke, oil, pixels, pixel } = paper()
  stroke({ mask: (x) => x >= 64 }, point(-8), point(180))
  assert.equal(pixel(68)[3], 0)
  assert.equal(oil.saveTile(64, 0, 64, 64), undefined)
  const initial = pixels.slice()
  oil.begin({ ...brush, tip: 'tube' }, point(16))
  oil.move(point(196))
  assert.notDeepEqual(pixels, initial)
  oil.cancel()
  assert.deepEqual(pixels, initial)
  oil.relight(315)
  assert.deepEqual(pixels, initial)
  const green = [32, 196, 88, 255]
  pixels.set(green, (48 * 229 + 33) * 4)
  oil.clearRegion(0, 0, 64, 64, true)
  oil.relight(135)
  assert.deepEqual([...pixel(33)], green)
  assert.ok(oil.saveTile(0, 0, 64, 64))
  oil.clearRegion(0, 0, 64, 64)
  oil.relight(315)
  assert.deepEqual([...pixel(33)], green)
  assert.equal(oil.saveTile(0, 0, 64, 64), undefined)
})
