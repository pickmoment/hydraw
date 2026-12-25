// Run with node --test tests/geometry.test.mjs. No browser or real canvas needed.
import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { dividerEraser } from '../src/geometry/dividers.js'
import { eraserPath, fillRegion, traceFill, editablePath, nodesPath } from '../src/geometry/index.js'

paper.setup([1200, 900])
const parse = (d) => {
  assert.ok(d && !/NaN|Infinity/.test(d))
  return new paper.CompoundPath({ pathData: d, insert: false })
}
const close = (a, b, tolerance = 0.2) => assert.ok(Math.abs(a - b) <= tolerance, a + ' ≈ ' + b)

test('eraser pressure, tilt, dots and degenerate input', () => {
  const line = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ]
  const draw = (points) => parse(eraserPath(points, 10))
  const round = draw(line)
  close(round.bounds.width, 110)
  close(round.bounds.height, 10)
  assert.ok(draw(line.map((p) => ({ ...p, p: 0.75 }))).area > round.area)
  assert.ok(draw(line.map((p) => ({ ...p, tiltY: 60 }))).area > round.area)
  close(draw([line[0], line[0]]).area, Math.PI * 25)
  assert.equal(eraserPath([], 10), '')
})

test('erasing part of a guide opens loops and preserves the curves on both sides', () => {
  const erase = dividerEraser(
    ['M0 0H100V100H0Z', 'M0 40C0 60 100 60 100 40', 'M0 10H15', 'M48 20H52'],
    5,
  )
  const cuts = erase({ x: 50, y: -10 }, { x: 50, y: 64 })
  assert.equal(cuts.get(0).length, 1)
  const loop = parse(cuts.get(0)[0]).firstChild
  assert.equal(loop.closed, false)
  close(loop.length, 390)
  const curves = cuts.get(1).map((d) => parse(d).firstChild)
  assert.equal(curves.length, 2)
  assert.ok(curves.every((p) => !p.firstCurve.isStraight()))
  close(curves[0].bounds.right, 45)
  close(curves[1].bounds.left, 55)
  assert.equal(cuts.has(2), false)
  assert.deepEqual(cuts.get(3), [])
  const next = erase({ x: 50, y: 64 }, { x: 50, y: 110 })
  assert.equal(next.get(0).length, 2)
  close(
    next.get(0).reduce((sum, d) => sum + parse(d).length, 0),
    380,
  )
})

test('stroke smoothing dampens jitter while preserving the pen endpoints', () => {
  const points = Array.from({ length: 61 }, (_, i) => ({ x: i, y: 20 + 3 * (i % 2) }))
  const raw = parse(eraserPath(points, 5, 0)),
    smooth = parse(eraserPath(points, 5, 1))
  assert.ok(smooth.length < raw.length)
  assert.ok(smooth.contains([0, 20]) && smooth.contains([60, 20]))
})

function blankMask() {
  const width = 128,
    height = 96,
    data = new Uint8ClampedArray(width * height * 4)
  const paint = (x, y, a = 255) => {
    data[4 * (x + y * width) + 3] = a
  }
  const box = (x, y, r) => {
    for (let t = -r; t <= r; ++t) {
      paint(x + t, y - r)
      paint(x + t, y + r)
      paint(x - r, y + t)
      paint(x + r, y + t)
    }
  }
  return { width, height, paint, box, getContext: () => ({ getImageData: () => ({ data }) }) }
}

test('fill preserves straight edges, holes and tiny enclosed details', () => {
  const m = blankMask()
  m.box(50, 45, 40)
  m.box(55, 45, 1)
  const fill = parse(fillRegion(m, 30, 46, 0))
  assert.equal(fill.children.length, 2)
  assert.ok(fill.contains([30, 46]) && !fill.contains([55.5, 45.5]))
  close(fill.bounds.left, 11, 0.3)
  close(fill.bounds.right, 90, 0.3)
  assert.ok(parse(fillRegion(m, 55, 45, 12)).contains([55.5, 45.5]))
  assert.equal(fillRegion(m, 10, 45, 0), null)
  assert.equal(fillRegion(m, 0, 0, 0), null)
})

test('shape labels bound the fill on both sides, including at the canvas edge', () => {
  const mask = blankMask()
  const { width, height } = mask
  const labels = new Uint32Array(width * height)
  const plane = { width, height, labels, data: mask.getContext().getImageData().data }
  for (let y = 20; y < 75; y++) labels.fill(1, y * width, y * width + 90)
  const full = traceFill(plane, 18, 35, 5)
  assert.equal(full.wholeLabel, 1)
  close(parse(full.d).bounds.left, 0, 0.3)
  assert.equal(traceFill(plane, 96, 45, 5), null)
  for (let y = 20; y < 75; y++) mask.paint(45, y)
  const left = traceFill(plane, 18, 35, 5)
  assert.equal(left.wholeLabel, 0)
  const area = parse(left.d)
  assert.ok(area.contains([10, 30]) && !area.contains([67, 30]))
})

test('disconnected islands of a shared shape are separate paint regions', () => {
  const mask = blankMask(),
    { width, height } = mask
  const labels = new Uint32Array(width * height)
  for (let y = 20; y < 75; y++) {
    labels.fill(1, y * width + 10, y * width + 40)
    labels.fill(1, y * width + 60, y * width + 100)
  }
  const region = traceFill(
    { width, height, labels, data: mask.getContext().getImageData().data },
    15,
    31,
    0,
  )
  assert.equal(region.wholeLabel, 0)
  assert.ok(!parse(region.d).contains([70, 31]))
})

test('divider paths block transitions without consuming painted pixels', () => {
  const mask = blankMask()
  const { width, height } = mask
  const labels = new Uint8Array(width * height).fill(1)
  const plane = {
    width,
    height,
    labels,
    data: mask.getContext().getImageData().data,
    dividers: ['M50 -10V110'],
  }
  const left = parse(traceFill(plane, 20, 40, 5, true).d)
  const right = parse(traceFill(plane, 70, 40, 5, true).d)
  assert.ok(left.contains([49.5, 40]) && !left.contains([50.5, 40]))
  assert.ok(right.contains([50.5, 40]) && !right.contains([49.5, 40]))
  // The tracer slightly overlaps both sides for antialiasing.
  assert.ok(left.bounds.right >= right.bounds.left)
  close(left.bounds.right, right.bounds.left, 0.5)
  plane.dividers = ['M0 0L130 130']
  const diagonal = parse(traceFill(plane, 10, 50, 5, true).d)
  assert.ok(diagonal.contains([10, 50]) && !diagonal.contains([50, 10]))
})

test('gap tolerance seals odd and even openings without spilling', () => {
  for (const width of [1, 2, 5, 8]) {
    const m = blankMask()
    m.box(50, 45, 30)
    for (let i = 0; i < width; ++i) m.paint(50 + i, 15, 80)
    assert.equal(fillRegion(m, 40, 45, width - 1), null)
    const area = parse(fillRegion(m, 40, 45, width))
    assert.ok(area.contains([40, 45]) && !area.contains([45, 10]))
    close(area.bounds.top, 16, 0.3)
  }
})

test('editing exposes original anchors of mixed open and closed paths without resampling', () => {
  const d = 'M0 10L20 0L40 10L50 20L55 35L50 50L40 60L20 70L0 60L-15 35ZM400 0q20 50 100 0'
  const before = parse(d),
    full = editablePath(d)
  assert.deepEqual(
    full.map((c) => c.closed),
    [true, false],
  )
  assert.ok(full[0].nodes.length > 8)
  assert.equal(full[0].nodes.length, before.children[0].segments.length)
  assert.equal(full[1].nodes.length, 2)
  close(parse(nodesPath(full)).area, before.area, 1)
  assert.equal(paper.project.activeLayer.children.length, 0)
})
