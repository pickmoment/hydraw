import test from 'node:test'
import assert from 'node:assert/strict'
import { createMedia } from '../src/watercolor/media.js'

const width = 256,
  height = 128
const point = (x = 64, y = 64, p = 1, time = 10) => ({ x, y, p, time })

// Working squares and whole-plate reads are the engine's only canvas operations.
function paper() {
  const pixels = new Uint8ClampedArray(width * height * 4)
  const ctx = {
    getImageData(x, y, w, h) {
      const data = new Uint8ClampedArray(w * h * 4)
      for (let row = 0; row < h; row++) {
        const j = 4 * (x + (y + row) * width)
        data.set(pixels.subarray(j, j + w * 4), row * w * 4)
      }
      return { width: w, height: h, data }
    },
    putImageData({ data, width: w, height: h }, x, y) {
      for (let row = 0; row < h; row++)
        pixels.set(data.subarray(row * w * 4, (row + 1) * w * 4), 4 * (x + (y + row) * width))
    },
  }
  const engine = createMedia({ width, height, getContext: () => ctx })
  function stroke(medium, tip, options = {}, from = point(), to) {
    engine.begin({ medium, tip, color: '#195fdb', size: 48, load: 1, seed: 37, ...options }, from)
    if (to) engine.move(to)
    const touched = []
    const load = engine.end((x, y) => touched.push([x, y]))
    return { load, touched }
  }
  const pixel = (x = 64, y = 64) => pixels.slice(4 * (x + y * width), 4 * (x + y * width) + 4)
  const count = (predicate = () => true) => {
    let n = 0
    for (let i = 0; i < width * height; i++)
      if (pixels[4 * i + 3] && predicate(i % width, Math.floor(i / width))) n++
    return n
  }
  return { pixels, engine, pixel, count, stroke }
}

test('sumi tones, pressure, dry bristles and paper moisture each affect a mark', () => {
  function dot(water, tip = 'ink', p = 1, load = 1) {
    const sheet = paper()
    sheet.stroke('ink', tip, { water, load }, point(64, 64, p))
    return sheet
  }
  assert.ok(dot(0.95).count() > dot(0.15).count())
  assert.ok(dot(0.8).count() > dot(0.8, 'dry').count())
  assert.ok(dot(0.3, 'fine', 0.9).count() > dot(0.3, 'fine', 0.2).count())
  assert.ok(dot(0.47).pixel()[3] > dot(0.47, 'ink', 1, 0.35).pixel()[3])
  const wet = dot(0.8),
    dry = dot(0.8)
  dry.engine.dry()
  for (const s of [wet, dry]) s.stroke('ink', 'ink', { water: 0.2, size: 22, color: '#771521' })
  assert.notDeepEqual(wet.pixels, dry.pixels)
})

test('a finger moves existing pastel and charcoal dust without introducing its palette color', () => {
  const colors = []
  for (const tip of ['pastel', 'charcoal']) {
    const sheet = paper()
    sheet.stroke('pastel', tip, { water: 0.4 })
    colors.push(sheet.pixel()[2])
    assert.equal(sheet.pixel(100)[3], 0)
    const { load } = sheet.stroke(
      'pastel',
      'smudge',
      { color: '#ff0000' },
      point(),
      point(146, 64, 1, 220),
    )
    const [r, , b, a] = sheet.pixel(100)
    assert.ok(a > 0 && b > r)
    assert.equal(load, 1)
  }
  assert.ok(colors[0] > colors[1])
})

test('opaque acrylic covers the underpainting, while a wet gouache pass reactivates it', () => {
  const base = paper()
  const paint = paper()
  for (const sheet of [base, paint]) {
    if (sheet === paint) sheet.stroke('acrylic', 'round', { color: '#ea1913' })
    sheet.stroke('acrylic', 'flat', { water: 0.4 })
  }
  assert.deepEqual(base.pixel(), paint.pixel())
  const blank = paper(),
    red = paper()
  red.stroke('gouache', 'flat', { color: '#ea1913' })
  for (const sheet of [blank, red]) sheet.stroke('gouache', 'round', { water: 0.8 })
  assert.ok(red.pixel()[0] > blank.pixel()[0] + 30)
  assert.ok(blank.pixel()[3] < base.pixel()[3])
})

test('print stamps mirror carved negative space, reuse the relief and take fresh ink', () => {
  const s = paper()
  s.stroke('print', 'roller', { water: 0 }, point(40))
  s.stroke('print', 'carve', { size: 12 }, point(28))
  assert.equal(s.pixel(28)[3], 0)
  assert.ok(s.pixel(52)[3] > 200)
  s.stroke('print', 'stamp', { color: '#df3414' }, point(121))
  assert.equal(s.pixel(133)[3], 0)
  assert.ok(s.pixel(109)[0] > 190)
  const before = s.pixels.slice()
  s.engine.begin({ medium: 'print', tip: 'carve', size: 40, color: '#111111', load: 1 }, point(32))
  s.engine.cancel()
  assert.deepEqual(s.pixels, before)
  s.stroke('print', 'stamp', { color: '#129156' }, point(200))
  assert.equal(s.pixel(212)[3], 0)
  assert.ok(s.pixel(188)[1] > 130)
})

test('spray density, distance, stencils and downward drips are distinct and reproducible', () => {
  const burst = (options, tip = 'spray', end) => {
    const s = paper()
    s.stroke('spray', tip, { size: 42, ...options }, point(64, 48), end)
    return s
  }
  const far = burst({ water: 1 }),
    near = burst({ water: 0 })
  assert.deepEqual(far.pixels, burst({ water: 1 }).pixels)
  assert.ok(far.count() > near.count())
  assert.ok(burst({ particles: 1 }).count() > burst({ particles: 0.1 }).count())
  assert.equal(
    near.count((x, y) => y > 67),
    0,
  )
  assert.ok(burst({ water: 0 }, 'drip').count((x, y) => y > 67) > 0)
  const shapes = ['circle', 'heart', 'star'].map((stencil) =>
    burst({ stencil }, 'spray', point(130, 48)),
  )
  for (const s of shapes) {
    assert.ok(s.count() > 100)
    assert.equal(
      s.count((x) => x > 106),
      0,
    )
  }
  assert.equal(
    shapes[0].count((x, y) => Math.hypot(x + 0.5 - 64, y + 0.5 - 48) > 42),
    0,
  )
  assert.ok(shapes[0].count() > shapes[1].count() && shapes[1].count() > shapes[2].count())
})

test('tesserae meet on the same grid, have visible colored grout and distinct finishes', () => {
  const faces = ['ceramic', 'glass', 'stone'].map((tip) => {
    const s = paper()
    s.stroke('mosaic', tip, { tileSize: 20, grout: 0.7, groutColor: '#ea2925', size: 76 }, point(70, 70))
    assert.ok(s.pixel(60, 60)[0] > 180)
    assert.ok(s.pixel(70, 70)[2] > s.pixel(70, 70)[0])
    return s.pixels
  })
  assert.notDeepEqual(faces[0], faces[1])
  assert.notDeepEqual(faces[1], faces[2])
})

test('all media obey a protection mask, report changed squares and restore interrupted strokes', () => {
  for (const [medium, tip] of [
    ['ink', 'ink'],
    ['pastel', 'pastel'],
    ['acrylic', 'knife'],
    ['gouache', 'round'],
    ['print', 'roller'],
    ['spray', 'spray'],
    ['mosaic', 'glass'],
  ]) {
    const s = paper()
    const { touched, load } = s.stroke(
      medium,
      tip,
      { mask: (x) => x >= 64 },
      point(56, 32),
      point(123, 32, 1, 300),
    )
    assert.ok(load < 1 && load > 0)
    assert.ok(s.count() > 0)
    assert.equal(
      s.count((x) => x >= 64),
      0,
    )
    assert.deepEqual(touched, [[0, 0]])
    const before = s.pixels.slice()
    s.engine.begin({ medium, tip, size: 48, color: '#772921', load: 1, seed: 70 }, point(155))
    assert.notDeepEqual(s.pixels, before)
    s.engine.cancel()
    assert.deepEqual(s.pixels, before)
  }
})
