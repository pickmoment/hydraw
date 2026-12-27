import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { transform } from '../src/input/transform.js'
import { guideTargets, nodeOverlay, transformOverlay } from '../src/input/smart-guides.js'
import { nodeEdit } from '../src/scene/node-edit.js'
import { corners } from '../src/scene/selection.js'

function matrixStub(t) {
  if (globalThis.DOMMatrix) return
  globalThis.DOMMatrix = class extends paper.Matrix {
    get e() {
      return this.tx
    }
    get f() {
      return this.ty
    }
    multiply(other) {
      return new this.constructor(this.appended(other).values)
    }
    transformPoint(point) {
      return this.transform(point)
    }
    inverse() {
      return new this.constructor(this.inverted().values)
    }
    scaleSelf(...args) {
      return this.scale(...args)
    }
  }
  t.after(() => delete globalThis.DOMMatrix)
}

const shape = (x, y) => ({ d: 'M0 0H40V20H0Z', fill: '#123456', m: [1, 0, 0, 1, x, y] })
const layer = (...items) => ({ visible: true, opacity: 1, items })
const scene = (...layers) => ({ width: 600, height: 400, layers })

test('node guides use actual selected points and stationary anchors in document space', (t) => {
  matrixStub(t)
  const i = { d: 'M0 0L20 10L60 40L80 20Z', m: [0, 2, -2, 0, 200, 90] }
  const s = { doc: scene(layer(i, shape(400, 320))), view: { s: 1 } }
  const edit = nodeEdit(s, i)
  const [a, b] = edit.contours[0].nodes
  edit.selected.add(a).add(b)
  const m = new DOMMatrix(i.m)
  const drag = { t: 'node', i, p: m.transformPoint(a), handle: { n: a }, originals: [[i, m]] }
  const points = () => Array.from(edit.selected, (n) => m.transformPoint(n))
  transform(s, drag, { x: 142, y: 208 }, {})
  const { targets } = s.transformGuide
  assert.deepEqual(
    targets.x.map(({ at }) => at),
    [0, 120, 160, 300, 400, 420, 440, 600],
  )
  assert.deepEqual(
    points().map(({ x, y }) => [x, y]),
    [
      [142, 208],
      [122, 248],
    ],
  )
  const svg = nodeOverlay(points(), targets, 1)
  assert.match(svg, /data-smart-guide="x" d="M120 205V253"/)
  assert.match(svg, /data-smart-guide="y" d="M115 210H147"/)
  assert.equal(nodeOverlay(points(), targets, 0.5), '')
  transform(s, drag, { x: 300, y: 330 }, {})
  assert.equal(s.transformGuide.targets, targets)
  assert.match(nodeOverlay(points(), targets, 1), /M300 -5V405/)
  assert.match(nodeOverlay(points(), targets, 1), /M295 330H445/)
})

test('disabled hints, stylus jitter and tangent drags do not start node guides', (t) => {
  matrixStub(t)
  const i = shape(100, 100)
  const s = { doc: scene(layer(i)), view: { s: 1 } }
  const edit = nodeEdit(s, i)
  const [n] = edit.contours[0].nodes
  edit.selected.add(n)
  const drag = { i, p: { x: 100, y: 100 }, handle: { n, side: 'out' }, originals: [[i]] }
  transform(s, { ...drag, t: 'node' }, { x: 101, y: 100 }, {})
  assert.equal(n.x, 0)
  assert.equal(s.transformGuide, undefined)
  transform(s, { ...drag, t: 'tangent' }, { x: 115, y: 100 }, {})
  assert.equal(s.transformGuide, undefined)
  s.smartGuides = false
  transform(s, { ...drag, t: 'node' }, { x: 115, y: 100 }, {})
  assert.equal(n.x, 15)
  assert.equal(s.transformGuide, undefined)
})

test('guide index uses visible transformed bounds, ignoring the dragged selection and invisible art', (t) => {
  matrixStub(t)
  const a = shape(10, 10),
    b = shape(80, 10)
  const reference = { ...shape(0, 0), m: [0, 1, -1, 0, 200, 80] }
  const doc = scene(
    layer(a, b, { ...shape(380, 30), opacity: 0 }, shape(-200, 0)),
    { ...layer(shape(420, 40)), visible: false },
    { ...layer(shape(500, 50)), opacity: 0 },
    { ...layer(reference), locked: true },
  )
  const targets = guideTargets(doc, [[a], [b]])
  assert.deepEqual(
    targets.x.map(({ at }) => at),
    [0, 180, 190, 200, 300, 600],
  )
  assert.deepEqual(
    targets.y.map(({ at }) => at),
    [0, 80, 100, 120, 200, 400],
  )
  const svg = transformOverlay(corners(reference), { targets, pointer: { x: 180, y: 90 } }, 1, doc)
  assert.match(svg, /40 × 20 px/)
})

test('moving shows canvas and object alignment within a screen tolerance without snapping coordinates', (t) => {
  matrixStub(t)
  const a = shape(40, 40)
  const doc = scene(layer(a, shape(120, 100)))
  const s = { doc }
  const drag = { t: 'move', p: { x: 40, y: 40 }, originals: [[a, new DOMMatrix(a.m)]] }
  transform(s, drag, { x: 282, y: 100 }, {})
  assert.deepEqual(a.m, [1, 0, 0, 1, 282, 100])
  const index = s.transformGuide.targets
  const overlay = (px) => transformOverlay(corners(a), s.transformGuide, px, doc)
  assert.match(overlay(1), /data-smart-guide="x" d="M300 /)
  assert.match(overlay(1), /data-smart-guide="y" d="M115 110H327"/)
  assert.doesNotMatch(overlay(0.5), /data-smart-guide="x"/)
  assert.match(overlay(0.5), /scale\(0.5\)/)
  transform(s, drag, { x: 0, y: 380 }, {})
  assert.equal(s.transformGuide.targets, index)
  assert.match(overlay(1), /data-smart-guide="x" d="M0 /)
  assert.match(overlay(1), /data-smart-guide="y" d="M-5 400H/)
})

test('resize displays document dimensions and disabling hints leaves the same transform', (t) => {
  matrixStub(t)
  const a = shape(0, 0)
  const doc = scene(layer(a))
  const drag = {
    t: 'scale',
    handle: { base: { x: 0, y: 0 } },
    p: { x: 40, y: 20 },
    originals: [[a, new DOMMatrix(a.m)]],
  }
  const state = { doc }
  transform(state, drag, { x: 80, y: 40 }, {})
  assert.match(transformOverlay(corners(a), state.transformGuide, 2, doc), /80 × 40 px/)
  const result = a.m
  const disabled = { doc, smartGuides: false }
  transform(disabled, drag, { x: 80, y: 40 }, {})
  assert.deepEqual(a.m, result)
  assert.equal(disabled.transformGuide, undefined)
})
