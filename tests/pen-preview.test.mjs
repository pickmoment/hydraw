import assert from 'node:assert/strict'
import test from 'node:test'
import paper from 'paper'
import { createPenPreview } from '../src/geometry/pen.js'
import { eraserPath } from '../src/geometry/stroke.js'
import { penPresets, presetPen } from '../src/geometry/pen-style.js'
import { createDrawing } from '../src/input/drawing.js'
import { createPainter } from '../src/editor/paint.js'
import { refresh } from '../src/scene/source.js'

function point(i) {
  return { x: 0.7 * i, y: 160 + 32 * Math.sin(i / 15) + (i % 77 < 42 ? 0 : 19) }
}

test('pen moves reuse settled layers and parse each symmetric outline once per frame', (t) => {
  let reads = 0
  let parsed = 0
  const frames = []
  const canvas = () => ({
    getContext() {
      return {
        canvas: this,
        globalAlpha: 1,
        clearRect() {},
        fillRect() {},
        save() {},
        restore() {},
        drawImage() {},
        setTransform() {},
        resetTransform() {},
        transform() {},
        fill() {},
      }
    },
  })
  const mocks = {
    document: { createElement: canvas },
    devicePixelRatio: 1,
    requestAnimationFrame: (callback) => frames.push(callback),
    Path2D: class {
      constructor() {
        parsed++
      }
    },
  }
  for (const [name, value] of Object.entries(mocks)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name)
    globalThis[name] = value
    t.after(() => {
      if (old) Object.defineProperty(globalThis, name, old)
      else delete globalThis[name]
    })
  }
  const settled = {
    get d() {
      reads++
      return ''
    },
  }
  const first = { d: 'M1 2L8 2L8 8Z', fill: 'black' }
  const copy = { ...first, m: [-1, 0, 0, 1, 100, 0] }
  const layer = {
    id: 'pen-preview',
    opacity: 1,
    visible: true,
    blend: 'normal',
    items: [settled, first, copy],
  }
  const pen = { layer, items: [first, copy] }
  const state = {
    doc: { width: 100, height: 100, layers: [layer] },
    view: { s: 1 },
    penPreview: pen,
  }
  const paint = createPainter(state, canvas())
  paint()
  frames.shift()()
  assert.ok(reads > 0)
  assert.equal(parsed, 1)
  reads = 0
  first.d = copy.d = 'M1 2L9 2L9 8Z'
  paint(pen)
  paint(pen)
  assert.equal(frames.length, 1)
  frames.shift()()
  assert.equal(reads, 0)
  assert.equal(parsed, 2)
  paint(pen)
  paint()
  frames.shift()()
  assert.ok(reads > 0, 'an ordinary repaint must revalidate the settled layer')
})

test('the joined preview matches one continuous outline across multiple block boundaries', () => {
  for (const [tip, join, smoothing] of [
    ['round', 'round', 0.55],
    ['marker', 'bevel', 1],
    ['highlight', 'miter', 0],
    ['taper', 'round', 0.55],
    ['pencil', 'round', 0.55],
    ['fountain', 'round', 0.55],
    ['flat', 'round', 0.55],
  ]) {
    const item = { ...presetPen(tip), smoothing, penMode: 'free', points: [] }
    item.penStyle.join = join
    if (tip === 'flat') Object.assign(item.penStyle, { followDirection: true, directionOffset: 36 })
    const preview = createPenPreview(item)
    for (const count of [250, 253, 300, 331, 400, 712, 715, 1051]) {
      while (item.points.length < count) {
        const i = item.points.length
        item.points.push({ ...point(i), p: (i % 11) / 10, t: i * 4, tiltX: 12 })
      }
      const live = preview()
      refresh(item)
      assert.equal(live.spine, item.spine)
      assert.equal(live.d, item.d)
    }
  }
})

test('flat nib previews keep the angle and dimensions of the final curved outline', () => {
  for (const angle of [0, 35, 90, 155]) {
    const item = { ...presetPen('flat'), penMode: 'free', points: [] }
    item.penStyle.nibAngle = angle
    const preview = createPenPreview(item)
    for (const count of [200, 423, 720]) {
      while (item.points.length < count) item.points.push(point(item.points.length))
      const live = preview()
      refresh(item)
      assert.equal(live.spine, item.spine)
      const path = (d) => new paper.Path({ pathData: d, insert: false })
      const a = path(live.d)
      const b = path(item.d)
      assert.ok(a.closed)
      for (const edge of ['left', 'top', 'right', 'bottom'])
        assert.ok(Math.abs(a.bounds[edge] - b.bounds[edge]) < 0.25)
      assert.ok(Math.abs(a.area / b.area - 1) < 0.005)
    }
  }
})

for (const tip of ['round', 'flat'])
  test(tip + ' preview never revisits settled samples', () => {
    const points = Array.from({ length: 3000 }, (_, i) => point(i))
    const preview = createPenPreview({ ...presetPen(tip), penMode: 'free', smoothing: 1, points })
    assert.ok(preview())
    for (let i = 0; i < 2000; ++i) {
      Object.defineProperty(points, i, { get: () => assert.fail('reread settled samples') })
    }
    for (let i = 3000; i < 3100; i += 10) {
      points.push(point(i))
      assert.ok(preview())
    }
  })

test('coalesced pen and eraser input is committed in full even if release beats the next frame', (t) => {
  if (!globalThis.DOMMatrix) {
    globalThis.DOMMatrix = class extends paper.Matrix {
      get e() {
        return this.tx
      }
      get f() {
        return this.ty
      }
    }
    t.after(() => delete globalThis.DOMMatrix)
  }
  const samples = Array.from({ length: 256 }, (_, i) => ({
    ...point(i),
    p: 0.1 + (i % 9) / 10,
    t: 2 * i,
    tiltX: i % 45,
    tiltY: 10 - (i % 23),
  }))
  const events = samples.map(({ p, t, ...fields }) => ({
    ...fields,
    pressure: p,
    pointerType: 'pen',
    timeStamp: t + 123,
  }))
  const coords = ({ x, y }) => ({ x, y })
  for (const tip of [...Object.keys(penPresets), 'dash', 'line', 'eraser']) {
    const pen = {
      ...presetPen(tip in penPresets ? tip : 'round'),
      penMode: tip === 'line' ? 'line' : 'free',
      smoothing: 0.55,
    }
    if (tip === 'dash') pen.penStyle.dash = 'dash'
    const layer = { visible: true, opacity: 1, items: [] }
    const tool = tip === 'eraser' ? 'eraser' : 'pen'
    const state = { tool, pen, eraser: 30, sym: true, rays: 3, center: { x: 200, y: 200 } }
    const drawing = createDrawing({ state, activeLayer: () => layer, coords })
    const drag = drawing.begin(events[0], { p: point(0), time: 123 }, {})
    function move(a, b) {
      const e = { ...events[b - 1], getCoalescedEvents: () => events.slice(a, b) }
      drawing.move(drag, e, coords(e))
    }
    move(1, 200)
    const pending = state.penPreview ?? state.eraserPreview
    assert.equal(pending.layer, layer)
    pending.update()
    pending.update = null
    const live = drag.items[0].d
    move(200, 230)
    move(230, 256)
    assert.equal(drag.items[0].d, live)
    drawing.finish(drag)
    if (tool === 'eraser') {
      assert.equal(state.eraserPreview, null)
      assert.equal(layer.items.length, 0)
      const expected = eraserPath(samples, state.eraser)
      for (const item of drag.items) assert.equal(item.d, expected)
      continue
    }
    assert.equal(state.penPreview, null)
    const reference = { ...pen, points: tip === 'line' ? [samples[0], samples.at(-1)] : samples }
    refresh(reference)
    assert.equal(layer.items.length, 3)
    for (const item of layer.items) {
      assert.deepEqual(item.points, reference.points)
      assert.equal(item.spine, reference.spine)
      assert.equal(item.d, reference.d)
    }
  }
})
