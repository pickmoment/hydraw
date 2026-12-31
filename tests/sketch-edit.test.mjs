import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { targets } from '../src/geometry/divider-snap.js'
import { gapBridges } from '../src/geometry/gaps.js'
import {
  splitGuide,
  redrawGuide,
  extendGuide,
  heldShape,
  crossedGuides,
  redundantGuides,
} from '../src/geometry/sketch-edit.js'

paper.setup([1200, 900])
const points = (...pairs) => pairs.map(([x, y]) => ({ x, y }))
const path = (d) => new paper.Path({ pathData: d, insert: false })
const options = { radius: 5, tolerance: 1, smooth: false, canMerge: () => true }
test('extend from either end, reverse the joining stroke and protect separate groups', () => {
  const paths = ['M100 0H200', 'M0 0H50']
  const original = targets(paths).map((p) => p.pathData)
  const drag = points([100, 0], [75, 30], [51, 1])
  const extend = (opts) => extendGuide(paths, 0, 0, drag, { ...options, ...opts }).changes
  const joined = extend()
  assert.deepEqual(joined.get(1), [])
  assert.deepEqual(
    path(joined.get(0)[0]).segments.map((s) => s.point.x),
    [0, 50, 75, 100, 200],
  )
  const separate = extend({ canMerge: () => false })
  assert.equal(separate.size, 1)
  assert.equal(path(separate.get(0)[0]).firstSegment.point.x, 50)
  const smooth = path(extend({ smooth: true }).get(0)[0])
  assert.ok(smooth.segments[1].isSmooth())
  assert.ok(smooth.segments[3].isSmooth())
  assert.deepEqual(
    targets(paths).map((p) => p.pathData),
    original,
  )
})

test('returning to the opposite tip closes the guide, and splitting a loop preserves its perimeter', () => {
  const { changes } = extendGuide(['M0 0H100V100'], 0, -1, points([100, 100], [0, 100], [1, 1]), options)
  const loop = path(changes.get(0)[0])
  assert.equal(loop.closed, true)
  assert.equal(loop.segments.length, 4)
  const [d] = splitGuide(loop, { x: 50, y: 0 }, 4)
  assert.equal(path(d).closed, false)
  assert.equal(path(d).length, 400)
  assert.ok(loop.closed)
  assert.equal(splitGuide(path(d), { x: 50, y: 0 }, 4), undefined)
  assert.equal(splitGuide(loop, { x: 50, y: 50 }, 4), undefined)
})

test('partial redraw follows the shorter arc through a closed seam and retains untouched curves', () => {
  const box = path('M0 0H100V100H0Z')
  const patch = points([25, 0], [5, 5], [0, 25])
  for (const drag of [patch, patch.toReversed()]) {
    const result = path(redrawGuide(box, drag, 3, 1))
    assert.ok(result.closed)
    assert.ok(result.getNearestPoint([5, 5]).equals([5, 5]))
    assert.ok(result.getNearestPoint([100, 100]).equals([100, 100]))
    assert.ok(!result.getNearestPoint([0, 0]).equals([0, 0]))
  }
  const curve = path('M0 0Q25 80 50 0H150Q175 80 200 0')
  const changed = path(redrawGuide(curve, points([135, 0], [100, 40], [65, 0]), 3, 1))
  assert.ok(
    changed.firstCurve.getPointAtTime(0.5).getDistance(curve.firstCurve.getPointAtTime(0.5)) < 1e-7,
  )
  assert.ok(
    changed.lastCurve.getPointAtTime(0.5).getDistance(curve.lastCurve.getPointAtTime(0.5)) < 1e-7,
  )
  assert.equal(redrawGuide(curve, points([135, 0], [100, 40]), 3, 1), undefined)
})

test('sweep picks crossed guides between sparse samples and only selected duplicates or short strokes are removed', () => {
  const paths = ['M10 0V50', 'M10 50V0', 'M10 40V0', 'M30 0v5', 'M70 0v2']
  const selected = crossedGuides(paths, { x: 0, y: 2 }, { x: 50, y: 2 }, 1)
  assert.deepEqual(selected, [0, 1, 2, 3])
  assert.deepEqual([...redundantGuides(paths, selected, 8).keys()], [1, 3])
  assert.deepEqual([...redundantGuides(paths, selected, 0).keys()], [1])
})

test('gap preview excludes connected ends and repeated repairs do not create extra bridges', () => {
  const paths = ['M0 0H50', 'M55 0H100', 'M70 0V20']
  const loose = []
  const gaps = [...gapBridges(paths, 8, undefined, undefined, loose)]
  assert.equal(loose.length, 3)
  assert.equal(gaps.length, 1)
  assert.equal([...gapBridges(paths.concat(gaps[0].bridge), 8)].length, 0)
})

test('held strokes recognize lines, circles, ellipses and rectangles but reject tiny or open scribbles', () => {
  const loop = (rx, ry) =>
    Array.from({ length: 65 }, (_, i) => ({
      x: 100 + rx * Math.cos((i * Math.PI) / 32),
      y: 100 + ry * Math.sin((i * Math.PI) / 32),
    }))
  assert.equal(heldShape(points([0, 0], [40, 2], [80, 0]), 1), 'M0 0L80 0')
  assert.equal(heldShape(points([0, 0], [5, 0]), 1), undefined)
  assert.equal(heldShape(points([0, 0], [30, 50], [60, 0], [90, 50]), 1), undefined)
  const arc = path(heldShape(loop(55, 55).slice(0, 44), 1))
  assert.ok(!arc.closed && arc.curves.every((c) => !c.isStraight()))
  assert.ok(Math.abs(arc.length - (55 * 43 * Math.PI) / 32) < 0.2)
  const circle = path(heldShape(loop(55, 56), 1))
  assert.ok(circle.closed && circle.bounds.width === circle.bounds.height)
  for (const height of [20, 35, 50, 65, 80]) {
    const loopPath = path(heldShape(loop(100, height), 1))
    assert.ok(loopPath.closed && loopPath.curves.every((c) => !c.isStraight()))
  }
  const oval = path(heldShape(loop(85, 40), 1))
  assert.equal(oval.bounds.width, 170)
  assert.equal(oval.bounds.height, 80)
  const rect = path(heldShape(points([10, 10], [110, 10], [110, 90], [10, 90], [10, 10]), 1))
  assert.ok(rect.closed && rect.curves.every((c) => c.isStraight()))
})

function trace(vertices) {
  const result = []
  for (const [i, a] of vertices.entries()) {
    const b = vertices[(i + 1) % vertices.length]
    for (let j = 0; j < 10; j++)
      result.push({
        x: a.x + ((b.x - a.x) * j) / 10 + Math.sin(i + j),
        y: a.y + ((b.y - a.y) * j) / 10 + Math.cos(i + j),
      })
  }
  return result.slice(4).concat(result.slice(0, 5))
}
const ring = (n, step = 1, star = false) =>
  Array.from({ length: n }, (_, i) => {
    const angle = 0.34 + (Math.PI * 2 * i * step) / n,
      r = star && i % 2 ? 42 : 90
    return { x: 120 + r * Math.cos(angle), y: 180 + r * Math.sin(angle) }
  })
test('holding straight-sided loops tolerates jitter, either direction and a seam between corners', () => {
  for (const n of [3, 4, 5, 6, 7, 8]) {
    const samples = trace(ring(n))
    for (const stroke of [samples, samples.toReversed()]) {
      const result = path(heldShape(stroke, 0.8))
      assert.ok(result.closed && result.curves.every((c) => c.isStraight()), n + ' sides')
      assert.equal(result.segments.length, n)
      if (n === 4) {
        const [a, b, c] = result.segments.map((s) => s.point)
        assert.ok(Math.abs(b.subtract(a).dot(c.subtract(b))) < 0.3)
        assert.ok(Math.abs(b.x - a.x) > 10 && Math.abs(b.y - a.y) > 10)
      }
    }
  }
})
test('held stars accept both outlines and single-stroke pentagrams', () => {
  for (const vertices of [ring(10, 1, true), ring(5, 2)]) {
    const shape = path(heldShape(trace(vertices).reverse(), 1))
    assert.ok(shape.closed)
    assert.equal(shape.segments.length, 10)
    assert.equal(shape.getCrossings().length, 0)
  }
})
test('held heart has a curved outline and the notch stays above its tip', () => {
  const heart = path(
    'M50 95 C40 80 0 55 0 29 C0 0 30 -10 50 18 C70 -10 100 0 100 29 C100 55 60 80 50 95Z',
  )
  const sample = Array.from({ length: 81 }, (_, i) => heart.getPointAt((heart.length * i) / 80))
  const result = path(heldShape(sample, 1))
  assert.ok(result.closed && result.curves.every((c) => !c.isStraight()))
  assert.equal(result.segments.length, 4)
  assert.ok(result.getNearestPoint([50, 18]).getDistance([50, 18]) < 4)
})
