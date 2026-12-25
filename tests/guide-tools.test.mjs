import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { dividerSection, guideAssist } from '../src/geometry/divider-section.js'
import { defaultPerspective, placeVanishingPoint, ruledLine } from '../src/input/perspective.js'
import { snapLine } from '../src/input/coordinates.js'

paper.setup([1200, 900])
const pathOf = (d) => new paper.Path({ pathData: d, insert: false })

test('trim a section, retaining both curved ends, handling T junctions and refusing ambiguities', () => {
  const d = 'M0 0C40 100 60 -100 100 0'
  const ds = [d, 'M25 -80V80', 'M75 -80V80']
  const section = dividerSection(ds, 0, { x: 50, y: 0 })
  assert.equal(section.rest.length, 2)
  const total = [section.d, ...section.rest].reduce((n, x) => n + pathOf(x).length, 0)
  assert.ok(Math.abs(total - pathOf(d).length) < 0.001)
  assert.equal(ds[0], d)
  assert.equal(dividerSection([d], 0, { x: 50, y: 0 }), null)
  const tee = ['M0 0H100', 'M50 0V50']
  assert.equal(dividerSection(tee, 0, { x: 50, y: 0 }, 2), null)
  assert.equal(dividerSection(tee, 1, { x: 50, y: 20 }), null)
  assert.equal(pathOf(dividerSection(tee, 0, { x: 20, y: 0 }).d).length, 50)
  assert.equal(dividerSection(['M0 0H100', 'M20 0H60'], 0, { x: 40, y: 0 }), null)
})

test('trim closed loops across the seam and require distinct intersection positions', () => {
  const box = 'M0 0H100V100H0Z'
  const paths = [box, 'M25 0V100']
  const left = dividerSection(paths, 0, { x: 0, y: 20 })
  assert.equal(pathOf(left.d).length, 150)
  assert.equal(pathOf(left.rest[0]).length, 250)
  assert.equal(dividerSection([box, 'M25 0V50'], 0, { x: 0, y: 20 }), null)
  const seam = dividerSection([box, 'M-10 -10L110 110'], 0, { x: 50, y: 0 })
  assert.equal(pathOf(seam.d).length, 200)
  assert.equal(pathOf(seam.rest[0]).length, 200)
})

test('assist follows the initial path across other lines, releasing beyond the screen radius', () => {
  const guide = guideAssist(['M0 0H100', 'M50 -50V50'], 0, 2, 0.75)
  assert.ok(Math.abs(guide({ x: 50, y: 6 }).y - 1.5) < 1e-6)
  assert.equal(guide({ x: 50, y: 16 }).y, 16)
  assert.ok(guide({ x: 50, y: 11 }).y > 3)
})

test('perspective modes share a horizon, keep depth aligned, and support Shift override', () => {
  const s = {
    doc: { width: 1000, height: 800 },
    sketching: true,
    dividerMode: 'line',
    perspective: defaultPerspective(1),
  }
  const start = { x: 100, y: 720 },
    end = { x: 350, y: 500 }
  const q = ruledLine(s, start, end)
  assert.equal(q.x + q.y, 820)
  assert.equal(ruledLine(s, start, { x: 200, y: 726 }).y, 720)
  assert.deepEqual(ruledLine(s, start, end, true), snapLine(start, end))
  s.perspective = defaultPerspective(2)
  placeVanishingPoint(s, { x: 55, y: 120 }, 0)
  assert.equal(s.perspective[1].y, 0.15)
  assert.equal(ruledLine(s, start, { x: 101, y: 620 }).x, 100)
  s.perspective = defaultPerspective(3)
  placeVanishingPoint(s, { x: 400, y: 20 }, 2)
  assert.equal(s.perspective[0].y, 0.4)
  assert.equal(ruledLine(s, start, { x: 250, y: 370 }).x, 250)
  s.eraseDivider = true
  assert.equal(ruledLine(s, start, end), end)
})
