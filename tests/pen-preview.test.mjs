import assert from 'node:assert/strict'
import test from 'node:test'
import paper from 'paper'
import { createPenPreview } from '../src/geometry/pen.js'
import { penPresets, presetPen } from '../src/geometry/pen-style.js'
import { createDrawing } from '../src/input/drawing.js'
import { refresh } from '../src/scene/source.js'

function point(i) {
  return { x: 0.7 * i, y: 160 + 32 * Math.sin(i / 15) + (i % 77 < 42 ? 0 : 19) }
}

test('the joined preview matches one continuous outline across multiple block boundaries', () => {
  for (const [tip, join, smoothing] of [
    ['round', 'round', 0.55],
    ['marker', 'bevel', 1],
    ['highlight', 'miter', 0],
  ]) {
    const item = { ...presetPen(tip), smoothing, penMode: 'free', points: [] }
    item.penStyle.join = join
    const preview = createPenPreview(item)
    for (const count of [250, 253, 300, 331, 400, 712, 715, 1051]) {
      while (item.points.length < count) item.points.push(point(item.points.length))
      const live = preview()
      refresh(item)
      assert.equal(live.spine, item.spine)
      assert.equal(live.d, item.d)
    }
  }
})

test('after the first block a new point never revisits old samples', () => {
  const points = Array.from({ length: 3000 }, (_, i) => point(i))
  const preview = createPenPreview({ ...presetPen('round'), penMode: 'free', smoothing: 1, points })
  assert.ok(preview())
  for (let i = 0; i < 2000; ++i) {
    Object.defineProperty(points, i, { get: () => assert.fail('reread settled samples') })
  }
  for (let i = 3000; i < 3100; i += 10) {
    points.push(point(i))
    assert.ok(preview())
  }
})

test('coalesced pen input is committed in full even if release beats the next frame', (t) => {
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
  for (const tip of [...Object.keys(penPresets), 'dash', 'line']) {
    const pen = {
      ...presetPen(tip in penPresets ? tip : 'round'),
      penMode: tip === 'line' ? 'line' : 'free',
      smoothing: 0.55,
    }
    if (tip === 'dash') pen.penStyle.dash = 'dash'
    const layer = { visible: true, opacity: 1, items: [] }
    const state = { tool: 'pen', pen, sym: true, rays: 3, center: { x: 200, y: 200 } }
    const drawing = createDrawing({ state, activeLayer: () => layer, coords })
    const drag = drawing.begin(events[0], { p: point(0), time: 123 }, {})
    function move(a, b) {
      const e = { ...events[b - 1], getCoalescedEvents: () => events.slice(a, b) }
      drawing.move(drag, e, coords(e))
    }
    move(1, 200)
    assert.equal(state.penPreview.layer, layer)
    state.penPreview.update()
    const live = layer.items[0].d
    move(200, 230)
    move(230, 256)
    assert.equal(layer.items[0].d, live)
    drawing.finish(drag)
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
