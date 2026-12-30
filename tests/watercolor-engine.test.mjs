import test from 'node:test'
import assert from 'node:assert/strict'
import { createStudioEngine } from '../src/watercolor/model.js'
import { defaultFeel } from '../src/watercolor/feel.js'
import { createWash } from '../src/watercolor/engine.js'
import { mixPigments } from '../src/watercolor/pigment.js'

const brush = { size: 36, tip: 'round', color: '#2368b4', seed: 23, load: 1, water: 0.85 }
const point = (x = 64, y = 48, time = 0, p = 1) => ({ x, y, time, p })

// A transparent paper with just the two ImageData operations used by the engine.
// Neither dimension divides evenly into its working tiles.
function sheet(engine = createWash) {
  const width = 133,
    height = 97
  const pixels = new Uint8ClampedArray(width * height * 4)
  const ctx = {
    getImageData(x, y, w, h) {
      const data = new Uint8ClampedArray(w * h * 4)
      for (let row = 0; row < h && y + row < height; row++) {
        const start = 4 * (x + (y + row) * width)
        data.set(pixels.subarray(start, start + 4 * Math.min(width - x, w)), row * w * 4)
      }
      return { width: w, height: h, data }
    },
    putImageData(image, x, y, left = 0, top = 0, w = image.width, h = image.height) {
      for (let row = top; row < top + h && y + row < height; row++) {
        const start = 4 * (left + row * image.width)
        pixels.set(
          image.data.subarray(start, start + 4 * Math.min(width - x - left, w)),
          4 * (left + x + (y + row) * width),
        )
      }
    },
  }
  const wash = engine({ width, height, getContext: () => ctx })
  function stroke(options = {}, start = point(), finish) {
    wash.begin({ ...brush, ...options }, start)
    if (finish) wash.move(finish)
    return wash.end()
  }
  function pixel(x = 64, y = 48) {
    const i = 4 * (x + width * y)
    return pixels.slice(i, i + 4)
  }
  return {
    wash,
    pixels,
    pixel,
    stroke,
    area: () => pixels.filter((v, i) => i % 4 === 3 && v > 0).length,
  }
}

test('studio tip angles rotate dots and change the width of a sweep across media', () => {
  for (const [medium, tip] of [
    ['watercolor', 'flat'],
    ['watercolor', 'dry'],
    ['oil', 'oilFlat'],
    ['oil', 'knife'],
    ['oil', 'scrape'],
    ['acrylic', 'flat'],
    ['acrylic', 'knife'],
    ['gouache', 'flat'],
    ['pastel', 'charcoal'],
    ['print', 'roller'],
  ]) {
    const draw = (brushAngle, sweep = false, directionOffset) => {
      const paper = sheet(createStudioEngine)
      const start = sweep ? point(28) : point()
      const end = sweep ? point(104, 48, 60) : undefined
      if (tip === 'scrape') paper.stroke({ medium, tip: 'oilRound', size: 64 }, start, end)
      const before = paper.pixels.slice()
      paper.stroke(
        { medium, tip, brushAngle, water: 0, followDirection: directionOffset != null, directionOffset },
        start,
        end,
      )
      return (x, y) => {
        const i = 4 * (x + 133 * y) + 3
        return Math.abs(paper.pixels[i] - before[i])
      }
    }
    const label = medium + ' ' + tip
    const diagonal = draw(45)
    assert.ok(diagonal(74, 58) > 0, label)
    assert.equal(diagonal(74, 37), 0, label)
    assert.equal(draw(0, true)(64, 62), 0, label)
    assert.ok(draw(90, true)(64, 62) > 0, label)
    assert.equal(draw(90, true, 0)(28, 62), 0, label)
    assert.ok(draw(0, true, 90)(64, 62) > 0, label)
  }
})

test('turning brushes follow each segment, leave a single tap and cancel without paint', () => {
  for (const [medium, tip] of [
    ['watercolor', 'flat'],
    ['oil', 'knife'],
    ['acrylic', 'flat'],
  ]) {
    const paper = sheet(createStudioEngine)
    const options = {
      ...brush,
      water: 0,
      medium,
      tip,
      brushAngle: 90,
      followDirection: true,
      directionOffset: 0,
      feel: { pressure: 0.8 },
    }
    const { wash, pixel } = paper
    wash.begin(options, point(24, 22))
    wash.move(point(24, 22, 1))
    wash.cancel()
    assert.equal(paper.area(), 0)
    wash.begin(options, point(24, 22))
    wash.move(point(102, 22, 40))
    wash.move(point(102, 82, 80))
    wash.end()
    assert.ok(pixel(48, 22)[3] && pixel(102, 60)[3], medium)
    assert.equal(pixel(48, 36)[3], 0, medium)
    assert.equal(pixel(88, 60)[3], 0, medium)
    paper.stroke(options, point(36, 72, 100))
    assert.ok(pixel(49, 72)[3], medium)
    assert.equal(pixel(36, 85)[3], 0, medium)
  }
})

test('studio tapers are independent, keep the middle wide and do not shrink dots', () => {
  for (const [medium, tip] of [
    ['watercolor', 'round'],
    ['oil', 'oilRound'],
    ['ink', 'ink'],
    ['acrylic', 'flat'],
  ]) {
    function draw(taperStart, taperEnd, dot = false) {
      const paper = sheet(createStudioEngine)
      const options = {
        medium,
        tip,
        water: 0,
        size: 24,
        followDirection: true,
        directionOffset: 90,
        feel: { taperStart, taperEnd, smoothing: 0.5 },
      }
      paper.stroke(options, point(15), dot ? undefined : point(117, 48, 95))
      return paper
    }
    const start = draw(1, 0),
      end = draw(0, 1),
      both = draw(1, 1)
    assert.equal(start.pixel(16, 55)[3], 0, medium)
    assert.ok(start.pixel(116, 55)[3], medium)
    assert.ok(end.pixel(16, 55)[3], medium)
    assert.equal(end.pixel(116, 55)[3], 0, medium)
    assert.ok(both.pixel(66, 55)[3], medium)
    assert.equal(both.pixel(16, 55)[3], 0, medium)
    assert.equal(both.pixel(116, 55)[3], 0, medium)
    assert.deepEqual(draw(1, 1, true).pixels, draw(0, 0, true).pixels)
    assert.ok(draw(0.5, 0.5).area() > both.area())
  }
})

test('short tapered strokes work with a single move and cancellation restores the paper', () => {
  const { wash, pixels, area, pixel } = sheet(createStudioEngine)
  const settings = { ...brush, medium: 'watercolor', feel: { taperStart: 1, taperEnd: 1 } }
  wash.begin(settings, point(52))
  wash.move(point(65, 48, 20))
  wash.end()
  assert.ok(area() > 20 && pixel(59, 48)[3])
  const saved = pixels.slice()
  wash.begin(settings, point(55))
  wash.move(point(112, 48, 100))
  wash.cancel()
  assert.deepEqual(pixels, saved)
})

test('partial guide protection attenuates paint without changing the interior across media', () => {
  for (const [medium, tip] of [
    ['watercolor', 'round'],
    ['oil', 'oilRound'],
    ['ink', 'ink'],
    ['pastel', 'pastel'],
    ['acrylic', 'round'],
    ['gouache', 'round'],
    ['print', 'roller'],
    ['spray', 'spray'],
    ['mosaic', 'glass'],
  ]) {
    const normal = sheet(createStudioEngine)
    const guided = sheet(createStudioEngine)
    const options = { medium, tip, thickness: 0.6 }
    normal.stroke(options)
    guided.stroke({ ...options, mask: (x) => (x < 64 ? 0 : x < 72 ? 0.5 : 1) })
    let full = 0,
      partial = 0
    for (let y = 0; y < 97; y++) {
      for (let x = 0; x < 133; x++) {
        const a = normal.pixel(x, y)[3]
        const b = guided.pixel(x, y)[3]
        if (x < 64) assert.equal(b, a, medium)
        else if (x >= 72) assert.equal(b, 0, medium)
        else {
          full += a
          partial += b
        }
      }
    }
    assert.ok(partial > 0 && partial < full, medium)
  }
})

test('studio controls change future marks across media and preserve default watercolor pixels', () => {
  const tips = {
    watercolor: 'round',
    oil: 'oilRound',
    ink: 'ink',
    pastel: 'pastel',
    acrylic: 'flat',
    gouache: 'round',
    print: 'roller',
    spray: 'spray',
    mosaic: 'glass',
  }
  for (const [medium, tip] of Object.entries(tips)) {
    const draw = (feel, p = 0.4, duration = 30) => {
      const paper = sheet(createStudioEngine)
      paper.stroke(
        { medium, tip, feel: { ...defaultFeel, ...feel } },
        point(28, 48, 0, p),
        point(105, 48, duration, p),
      )
      return paper
    }
    const original = draw({})
    if (medium === 'watercolor') {
      const direct = sheet()
      direct.stroke({}, point(28, 48, 0, 0.4), point(105, 48, 30, 0.4))
      assert.deepEqual(original.pixels, direct.pixels)
    }
    assert.notDeepEqual(draw({ texture: 0 }).pixels, original.pixels, medium)
    assert.deepEqual(draw({ pressure: 0 }).pixels, draw({}, 1).pixels, medium)
    assert.deepEqual(draw({ speed: 0 }, null, 5).pixels, draw({ speed: 0 }, null, 500).pixels, medium)
    if (['watercolor', 'ink', 'oil'].includes(medium)) {
      assert.ok(draw({ pressure: 2 }).area() < original.area(), medium)
      assert.ok(draw({}, null, 5).area() < draw({}, null, 500).area(), medium)
    }
  }
})

test('stabilization smooths jitter, preserves the end, and respects cancellation and guides', () => {
  const options = {
    ...brush,
    medium: 'watercolor',
    size: 4,
    water: 0,
    feel: { ...defaultFeel, smoothing: 1 },
  }
  const { wash, pixel, pixels } = sheet(createStudioEngine)
  function move(guided) {
    wash.begin({ ...options, guided }, point(16, 48))
    wash.move(point(20, 57, 5))
    wash.move(point(24, 48, 10))
    wash.move(point(100, 48, 20))
  }
  move(false)
  assert.equal(pixel(20, 57)[3], 0)
  assert.equal(pixel(100, 48)[3], 0)
  wash.cancel()
  assert.ok(!pixels.some(Boolean))
  move(false)
  wash.end()
  assert.ok(pixel(100, 48)[3])
  assert.equal(pixel(20, 57)[3], 0)
  move(true)
  wash.end()
  assert.ok(pixel(20, 57)[3])
})

test('mixing and wet pickup produce green, and timed drying matches the dry command', () => {
  const yellow = [246, 203, 56],
    blue = [35, 104, 180]
  const [r, g, b] = mixPigments(yellow, blue, 0.5)
  assert.ok(g > Math.max(r, b))
  assert.deepEqual(mixPigments(yellow, blue, 0), yellow)
  assert.deepEqual(mixPigments(yellow, blue, 1), blue)
  const paint = (time, dry) => {
    const paper = sheet()
    paper.stroke({ color: '#f6cb38' })
    if (dry) paper.wash.dry()
    paper.stroke({}, point(64, 48, time))
    return paper
  }
  const wet = paint(100, false),
    dried = paint(100, true)
  assert.deepEqual(dried.pixels, paint(30000, false).pixels)
  assert.deepEqual(wet.pixels, paint(100, false).pixels)
  assert.ok(wet.area() > dried.area())
  assert.ok(wet.pixel()[1] > dried.pixel()[1])
})

test('wet paper blooms without palette pigment, water spreads color and tissue lifts it', () => {
  const paper = sheet()
  paper.stroke({ tip: 'water', size: 80 })
  assert.equal(paper.area(), 0)
  paper.stroke()
  const plain = sheet()
  plain.stroke()
  assert.ok(paper.area() > plain.area())
  const alpha = paper.pixel()[3]
  paper.stroke({ tip: 'water', color: '#ff0000', size: 26 }, point(), point(120, 48, 100))
  assert.ok(paper.pixel()[3] < alpha)
  const [r, , b, a] = paper.pixel(96, 48)
  assert.ok(a > 0 && b > r)
  const before = paper.pixel()[3]
  paper.stroke({ tip: 'tissue' })
  assert.ok(paper.pixel()[3] < before)
})

test('nib, pressure, speed and pigment load affect footprint and remaining paint', () => {
  function dab(tip, p = 1) {
    const paper = sheet()
    paper.stroke({ tip }, point(64, 48, 0, p))
    return paper.area()
  }
  assert.ok(dab('round') > dab('flat'))
  assert.ok(dab('round') > dab('dry'))
  assert.ok(dab('fine', 1) > dab('fine', 0.2))
  function line(time) {
    const paper = sheet()
    const remaining = paper.stroke({}, point(14, 48, 0, null), point(119, 48, time, null))
    assert.ok(remaining > 0 && remaining < sheet().stroke())
    return paper.area()
  }
  assert.ok(line(500) > line(12))
})

test('cancelling a stroke preserves wet paint even across tiles and clipped edges', () => {
  const { wash, pixels, stroke } = sheet()
  stroke()
  const before = pixels.slice()
  wash.begin({ ...brush, tip: 'tissue' }, point(-5, 48))
  wash.move(point(145, 48, 100))
  assert.notDeepEqual(pixels, before)
  wash.cancel()
  assert.deepEqual(pixels, before)
  const reference = sheet()
  reference.stroke()
  const coat = { color: '#f6cb38' }
  stroke(coat)
  reference.stroke(coat)
  assert.deepEqual(pixels, reference.pixels)
  wash.begin(brush, point(132, 96))
  const touched = []
  wash.end((x, y) => touched.push([x, y]))
  assert.deepEqual(
    touched.sort(([a], [b]) => a - b),
    [
      [64, 64],
      [128, 64],
    ],
  )
  wash.begin(brush, point(-99, 0))
  wash.end(() => assert.fail('outside the paper'))
})
