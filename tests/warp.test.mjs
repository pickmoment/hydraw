import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { canWarp, createWarp } from '../src/scene/warp.js'
import { penDefaults } from '../src/geometry/pen-style.js'
import { refresh } from '../src/scene/source.js'

const box = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]
const square = 'M0 0H100V100H0Z'

test('a curved segment follows the warp between its original anchors', () => {
  const item = { d: 'M0 90C0 -20 100 -20 100 90' }
  const warp = createWarp([item], box)
  warp.apply(4, { x: 24, y: -80 })
  const warped = new paper.Path({ pathData: item.d, insert: false })
  for (let i = 0; i <= 100; i++) {
    const t = i / 100
    const u = t * t * (3 - 2 * t)
    const v = 0.9 - 3.3 * t * (1 - t)
    const p = warp.point(u, v)
    assert.ok(warped.getNearestLocation([p.x, p.y]).distance < 0.12)
  }
})

test('corner and edge drags share the original curves, including the closing edge and holes', () => {
  const item = { d: square + 'M25 25V75H75V25Z', contourFills: ['red', 'red'] }
  const before = structuredClone(item)
  const warp = createWarp([item], box)
  warp.apply(7, { x: -50, y: 0 })
  const first = item.d
  const path = new paper.CompoundPath({ pathData: item.d, insert: false })
  assert.equal(path.children.length, 2)
  assert.ok(path.children.every((c) => c.closed))
  assert.ok(Math.abs(path.bounds.left + 50) < 1e-7)
  assert.ok(Math.abs(path.children[1].bounds.left + 12.5) < 1e-7)
  warp.apply(0, { x: 10, y: 20 })
  assert.deepEqual(warp.point(0, 0.5), { x: -45, y: 60 })
  warp.apply(0, { x: 0, y: 0 })
  assert.equal(item.d, first)
  warp.apply(7, { x: 0, y: 0 })
  assert.deepEqual(item, before)
  item.d = square
  assert.equal(warp.matches([item]), false)
})

test('the same local warp reaches masks, patches, gradients and brush marks under rotation', () => {
  const m = [0, 2, -1, 0, 110, 30]
  const corners = box.map(({ x, y }) => ({ x: 110 - y, y: 30 + 2 * x }))
  const mask = 'M50 0H55V60H50Z'
  const item = {
    d: square,
    m,
    cuts: [mask],
    patches: [{ d: mask, fill: 'blue' }],
    gradient: { x1: 50, y1: 0, x2: 50, y2: 100, angle: 90 },
    underpaint: [
      {
        touches: [
          {
            clip: mask,
            points: [
              { x: 50, y: 0 },
              { x: 50, y: 100 },
            ],
          },
        ],
      },
    ],
  }
  const warp = createWarp([item], corners)
  warp.apply(4, { x: 20, y: 0 })
  assert.deepEqual(item.m, m)
  assert.match(item.cuts[0], /^M50 -20/)
  assert.equal(item.cuts[0], item.patches[0].d)
  assert.equal(item.cuts[0], item.underpaint[0].touches[0].clip)
  assert.deepEqual(item.underpaint[0].touches[0].points, [
    { x: 50, y: -20 },
    { x: 50, y: 100 },
  ])
  assert.equal(item.gradient.y1, -20)
  assert.equal(item.gradient.y2, 100)
})

test('bending an open pen regenerates its outline and preserves the editable pressure source', () => {
  const item = {
    ...penDefaults,
    penMode: 'line',
    points: [
      { x: 0, y: 50, p: 0.1 },
      { x: 100, y: 50, p: 0.8 },
    ],
  }
  refresh(item)
  const before = structuredClone(item)
  const warp = createWarp([item], box)
  warp.apply(4, { x: 0, y: -40 })
  assert.equal(item.penMode, 'edited')
  assert.deepEqual(item.points, before.points)
  assert.match(item.spine, /C/)
  assert.notEqual(item.d, before.d)
  const path = new paper.Path({ pathData: item.spine, insert: false })
  assert.ok(!path.closed && Math.abs(path.bounds.top - 30) < 1e-7)
  warp.apply(4, { x: 0, y: 0 })
  assert.deepEqual(item, before)
})

test('a mixed selection never silently warps only the supported members', () => {
  const item = { d: square }
  assert.ok(canWarp([item]))
  for (const other of [{ text: {} }, { raster: 'image' }, { m: [1, 0, 0, 0, 0, 0] }])
    assert.equal(canWarp([item, { ...item, ...other }]), false)
})
