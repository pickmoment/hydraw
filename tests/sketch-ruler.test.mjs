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
      assert.ok(Math.abs(bounds.width - r.w) < 1e-5, form)
      const rotated = rulerGeometry({ ...r, angle: 90 })
      assert.ok(Math.abs(rotated.bounds.height - r.w) < 1e-5, form)
      if (kind === 'triangle') {
        const angle = (Math.atan(bounds.height / bounds.width) * 180) / Math.PI
        assert.ok(Math.abs(angle - (form === 'equal' ? 45 : 30)) < 1e-5)
      }
    }
  }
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
