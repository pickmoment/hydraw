import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { dividerSection, guideAssist } from '../src/geometry/divider-section.js'
import { connectedDividers } from '../src/geometry/divider-snap.js'
import { defaultPerspective, placeVanishingPoint, ruledLine } from '../src/input/perspective.js'
import { snapLine } from '../src/input/coordinates.js'

paper.setup([1200, 900])
const pathOf = (d) => new paper.Path({ pathData: d, insert: false })

test('connected tracing follows crossings, branches, overlaps and loops only once', () => {
  const paths = [
    'M0 0H100',
    'M100 100V0',
    'M100 100Q0 100 0 0',
    'M100 0L150 -50',
    'M50 -10V10', // crossing
    'M25 0V50', // endpoint on an interior point
    'M0 0H-100V100Z', // closed path touching at a corner
    'M40 -5H60', // reached via the crossing
    'M60 -5H80', // collinear endpoint
    'M70 -5H90', // overlap
    'M150.1 -50H200', // small gap
    'M-70 10H-40', // inside the closed path without touching
  ]
  const group = connectedDividers(paths, 1)
  assert.deepEqual(group, new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]))
  assert.equal(connectedDividers(paths, 9), group)
  for (const i of [10, 11]) assert.deepEqual(connectedDividers(paths, i), new Set([i]))
  assert.deepEqual(connectedDividers(paths.with(4, 'M50 1V10'), 7), new Set([7, 8, 9]))
})

test('connected tracing includes tangencies and rounded snaps to a curve, but skips gaps', () => {
  const paths = ['M0 0H100', 'M0 50Q50 -50 100 50', 'M33.333 5.556V20', 'M90 32.01V50']
  assert.deepEqual(connectedDividers(paths, 0), new Set([0, 1, 2]))
})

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

test('whole strokes are optional for unsplit guides, never ambiguous crossings or overlaps', () => {
  const curve = 'M0 0Q50 80 100 0'
  const box = 'M0 0H100V100H0Z'
  const select = (paths, x, y) => dividerSection(paths, 0, { x, y }, 2, { allowWhole: true })
  for (const paths of [
    [curve],
    [box],
    [box, 'M25 0V50'],
    [curve, 'M0 0V-50'],
    [curve, 'M0 -10V10', 'M100 -10V10'],
  ]) {
    const section = select(paths, 50, 40)
    assert.equal(section.d, paths[0])
    assert.deepEqual(section.rest, [])
    assert.equal(select(paths, 51, 40), section)
    assert.equal(dividerSection(paths, 0, { x: 50, y: 40 }), null)
  }
  assert.equal(select([curve, 'M0 0V-50'], 0, 0), null)
  assert.equal(select([box, 'M25 0V50'], 25, 0), null)
  assert.equal(select(['M0 0H100', 'M50 -30V30'], 51, 0), null)
  assert.equal(select(['M0 0H100', 'M25 0H75'], 30, 0), null)
})

test('a rounded T junction splits the curve and protects the contact without splitting the branch', () => {
  const curve = 'M0 50Q50 -50 100 50'
  const paths = [curve, 'M33.333 5.556V20']
  const select = (index, x, y) => dividerSection(paths, index, { x, y }, 2, { allowWhole: true })
  const right = select(0, 50, 0)
  assert.equal(right.rest.length, 1)
  assert.ok(Math.abs(pathOf(right.d).firstSegment.point.x - 33.333) < 0.001)
  assert.equal(select(0, 33.333, 5.556), null)
  assert.equal(select(1, 33.333, 5.556), null)
  assert.deepEqual(select(1, 33.333, 15), { d: paths[1], rest: [] })
  const past = [curve, 'M33.333 5.555V20']
  assert.deepEqual(dividerSection(past, 1, { x: 33.333, y: 15 }, 2, { allowWhole: true }), {
    d: past[1],
    rest: [],
  })
  assert.equal(dividerSection([curve, 'M33.333 5.56V20'], 0, { x: 50, y: 0 }), null)
})

test('assist follows the initial path across other lines, releasing beyond the screen radius', () => {
  const guide = guideAssist(['M0 0H100', 'M50 -50V50'], 0, 2, 0.75)
  assert.ok(Math.abs(guide({ x: 50, y: 6 }).y - 1.5) < 1e-6)
  assert.equal(guide({ x: 50, y: 16 }).y, 16)
  assert.ok(guide({ x: 50, y: 11 }).y > 3)
})

test('full assist locks beyond the falloff radius and clamps at open ends', () => {
  const paths = ['M0 0H100V100', 'M50 -300V300']
  const guide = guideAssist(paths, 0, 2, 1)
  assert.deepEqual(guide({ x: 50, y: -9 }), { x: 50, y: 0 })
  assert.deepEqual(guide({ x: 50, y: -200 }), { x: 50, y: 0 })
  assert.deepEqual(guide({ x: 450, y: 400 }), { x: 100, y: 100 })
  const stroke = pathOf(guide.spine())
  assert.ok(stroke.getPointAt(50).equals([100, 0]))
  assert.equal(stroke.length, 150)
  guide({ x: 100, y: 50 })
  assert.equal(pathOf(guide.spine()).length, 150)
  assert.equal(guideAssist(paths, 0, 2, 0.99)({ x: 50, y: -200 }).y, -200)
})

test('full assist preserves a sparse reverse Bézier trace and the original divider', () => {
  const d = 'M0 0C0 200 200 200 200 0'
  const original = pathOf(d)
  const guide = guideAssist([d], 0, 1, 1)
  guide(original.getPointAt(350))
  guide(original.getPointAt(50))
  const stroke = pathOf(guide.spine())
  assert.ok(Math.abs(stroke.length - 300) < 0.001)
  for (let n = 0; n < 300; n += 10) {
    assert.ok(stroke.getPointAt(n).getDistance(original.getPointAt(350 - n)) < 0.001)
  }
  guide({ x: 0, y: 0 })
  assert.ok(Math.abs(pathOf(guide.spine()).length - 350) < 0.001)
})

test('full assist crosses the closed path seam in either direction without a chord', () => {
  const box = ['M0 0H100V100H0Z']
  for (const reverse of [false, true]) {
    const guide = guideAssist(box, 0, 1, 1)
    const samples = [
      { x: 0, y: 20 },
      { x: 30, y: 0 },
    ]
    if (reverse) samples.reverse()
    samples.forEach(guide)
    const stroke = pathOf(guide.spine())
    assert.equal(stroke.length, 50)
    assert.equal(stroke.closed, false)
    assert.ok(stroke.firstSegment.point.equals([samples[0].x, samples[0].y]))
  }
  const lap = guideAssist(box, 0, 1, 1)
  for (const [x, y] of [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
    [0, 0],
  ])
    lap({ x, y })
  assert.equal(pathOf(lap.spine()).closed, true)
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
