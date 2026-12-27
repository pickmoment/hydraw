import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import {
  newRuler,
  rulerGeometry,
  rulerHandles,
  rulerHit,
  rulerForms,
  adjustRuler,
  startRuler,
} from '../src/input/sketch-ruler.js'
import { dist } from '../src/input/coordinates.js'

const state = { doc: { width: 1200, height: 900, layers: [] }, view: { s: 1 } }

test('straightedge pivots around the opposite handle and locking keeps the same axis', () => {
  const ruler = newRuler(state)
  for (const handle of ['left', 'right']) {
    const fixed = handle === 'left' ? 'right' : 'left'
    const handles = rulerHandles(ruler, 1)
    const p = handles[handle]
    const to = { x: ruler.x, y: ruler.y + ruler.w / 2 }
    const drag = { ruler, handle, p }
    const turned = adjustRuler(drag, to, false, state.doc)
    assert.equal(turned.angle, handle === 'left' ? -45 : 45)
    assert.ok(dist(rulerHandles(turned, 1)[fixed], handles[fixed]) < 1e-6)
    assert.ok(dist(rulerHandles(turned, 1)[handle], to) < 1e-6)
    const locked = adjustRuler({ ...drag, ruler: { ...ruler, locked: true } }, to, false, state.doc)
    assert.equal(locked.angle, 0)
    assert.equal(locked.w, ruler.w / 2)
    assert.equal(locked.y, ruler.y)
  }
})

test('all template edges stay editable, rotate around the ruler and match the requested width', () => {
  for (const [kind, forms] of Object.entries(rulerForms)) {
    for (const form of Object.keys(forms)) {
      const r = { ...newRuler(state, kind), form }
      const { edges, bounds } = rulerGeometry(r)
      const path = new paper.Path({ pathData: edges[0], insert: false })
      assert.equal(path.closed, kind !== 'curve', form)
      const width = form === 'sector' ? r.w / Math.SQRT2 : r.w
      assert.ok(Math.abs(bounds.width - width) < 1e-5, form)
      const rotated = rulerGeometry({ ...r, angle: 90 })
      assert.ok(Math.abs(rotated.bounds.height - width) < 1e-5, form)
      if (['equal', 'wide', 'mirror'].includes(form)) {
        const angle = (Math.atan(bounds.height / bounds.width) * 180) / Math.PI
        assert.ok(Math.abs(angle - (form === 'equal' ? 45 : 30)) < 1e-5)
      }
    }
  }
})

function template(form, props = {}, kind = 'shape') {
  const r = { ...newRuler(state, kind), w: 300, h: 120, form, ...props }
  return rulerGeometry(r).edges.map((pathData) => new paper.Path({ pathData, insert: false }))
}

test('triangle presets and freely placed vertices preserve the base and requested height', () => {
  const [equal] = template('equilateral', {}, 'triangle')
  for (const side of equal.curves) assert.ok(Math.abs(side.length - 300) < 1e-4)
  const [isosceles] = template('isosceles', {}, 'triangle')
  assert.equal(isosceles.curves[1].length, isosceles.curves[2].length)
  for (const apex of [0, 21, 50, 100]) {
    const [triangle] = template('custom', { apex }, 'triangle')
    assert.equal(triangle.bounds.height, 120)
    assert.equal(triangle.lastSegment.point.x, 450 + 3 * apex)
    assert.equal(Math.abs(triangle.area), 18000)
  }
})

test('corner radius is relative to the shorter side and can be applied to individual corners', () => {
  const [sharp] = template('round', { corner: 0 })
  assert.equal(sharp.segments.length, 4)
  const [one] = template('round', { corner: 25, corners: [true, false, false, false] })
  assert.equal(one.curves.filter((c) => c.hasHandles()).length, 1)
  assert.equal(one.firstSegment.point.x - one.bounds.left, 30)
  const [capsule] = template('round', { corner: 50 })
  assert.equal(capsule.curves.length, 6)
  assert.ok(capsule.curves.every((c) => c.length > 0))
})

test('wave counts change the number of smooth cycles without changing the total size', () => {
  for (const waves of [1, 5, 24]) {
    const [wave] = template('wave', { waves }, 'curve')
    const [reverse] = template('wave', { waves, flip: true }, 'curve')
    assert.equal(wave.curves.length, waves * 2)
    assert.equal(wave.bounds.width, 300)
    assert.equal(wave.bounds.height, 120)
    assert.equal(wave.curves[0].getPointAtTime(0.5).y, 390)
    assert.equal(reverse.curves[0].getPointAtTime(0.5).y, 510)
    for (const node of wave.segments.slice(1, -1)) assert.ok(node.isSmooth())
  }
})

test('sectors and arcs share a fixed center across small, reflex and complete sweeps', () => {
  for (const sweep of [1, 45, 90, 180, 240, 359, 360]) {
    const [sector] = template('sector', { sweep })
    const [arc] = template('arch', { sweep }, 'curve')
    const [ring, inside] = template('sector', { sweep, hole: 50 })
    const expected = (Math.PI * 150 ** 2 * sweep) / 360
    assert.equal(sector.closed, true)
    assert.equal(arc.closed, sweep === 360)
    assert.ok(Math.abs(Math.abs(sector.area) / expected - 1) < 0.001)
    const area = Math.abs(ring.area) - (inside ? Math.abs(inside.area) : 0)
    assert.ok(Math.abs(area / expected - 0.75) < 0.001)
    assert.ok(Math.abs(arc.length / ((Math.PI * 300 * sweep) / 360) - 1) < 0.001)
    for (const node of arc.segments)
      assert.ok(Math.abs(dist(node.point, { x: 600, y: 450 }) - 150) < 1e-4)
    if (sweep === 360) assert.ok(inside.closed && ring.closed)
  }
})

test('stars adjust both point count and inner radius', () => {
  const [star] = template('star', { tips: 8, inner: 30 })
  assert.equal(star.segments.length, 16)
  for (const [index, node] of star.segments.entries())
    assert.ok(Math.abs(dist(node.point, star.bounds.center) - (index % 2 ? 45 : 150)) < 1e-4)
})

test('tracing stays on the chosen edge even across the body, while hit tolerance follows zoom', () => {
  const ruler = { ...newRuler(state), angle: 90 }
  const p = { x: ruler.x + ruler.h / 2 + 6, y: ruler.y - 100 }
  assert.equal(rulerHit(ruler, p, 9, 0.5).handle, 'move')
  const drag = startRuler({ ...state, ruler }, { p, tolerance: 9 })
  drag.project({ x: ruler.x - ruler.h / 2, y: ruler.y + 100 })
  const segment = new paper.Path({ pathData: drag.project.spine(), insert: false })
  assert.equal(segment.bounds.x, ruler.x + ruler.h / 2)
  assert.equal(segment.bounds.width, 0)
  assert.equal(segment.length, 200)
})
