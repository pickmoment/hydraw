import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validMotion, motionDoc, shiftMotion, hasKey } from '../src/animation/motion.js'

const key = (index, extra = {}) => ({
  index,
  x: 0,
  y: 0,
  rotation: 0,
  scale: 100,
  opacity: 100,
  tint: 0,
  color: '#000000',
  visibility: 'inherit',
  ease: 'linear',
  ...extra,
})
const track = (id, keys, extra = {}) => ({ id, keys, pivotX: 0, pivotY: 0, ...extra })
const layer = {
  id: 'arm',
  visible: true,
  opacity: 0.8,
  dividers: ['M0 0L10 0'],
  items: [{ id: 'line', m: [1, 0, 0, 1, 2, 3], fill: '#ff0000', stroke: 'none' }],
}
const doc = { width: 100, height: 100, layers: [layer] }

test('motion validates ordered keys, poses, parents and timeline bounds', () => {
  assert.equal(validMotion({}), true)
  assert.equal(
    validMotion(
      {
        tracks: [track('arm', [key(2)], { parent: 'body' })],
        poses: [{ name: 'pose', parts: [{ id: 'arm', state: key(0) }] }],
      },
      3,
    ),
    true,
  )
  for (const bad of [
    null,
    [],
    { poses: [null] },
    { tracks: 1 },
    { tracks: [null] },
    { tracks: [track('a', [key(3)])] },
    { tracks: [track('a', [key(1), key(1)])] },
    { tracks: [track('a', []), track('a', [])] },
    { tracks: [track('a', [], { parent: 'b' }), track('b', [], { parent: 'a' })] },
    ...[
      { x: NaN },
      { y: Infinity },
      { scale: 0 },
      { opacity: -1 },
      { color: 'blue' },
      { ease: 'toString' },
      { visibility: 'x' },
    ].map((overrides) => ({ tracks: [track('a', [key(0, overrides)])] })),
  ])
    assert.equal(validMotion(bad, 3), false)
})

test('translation, opacity, vector tint and cuts are sampled without mutating the drawing', () => {
  const before = structuredClone(doc)
  const motion = {
    tracks: [
      track('arm', [
        key(0, { ease: 'in' }),
        key(4, { x: 40, opacity: 0, tint: 100, color: '#0000ff', visibility: 'hide' }),
      ]),
    ],
  }
  const out = motionDoc(doc, motion, 2).layers[0]
  assert.deepEqual(out.items[0].m, [1, 0, 0, 1, 12, 3])
  assert.equal(out.id, layer.id)
  assert.ok(Math.abs(out.opacity - 0.6) < 1e-8)
  assert.equal(out.visible, true)
  assert.equal(out.items[0].fill, '#bf0040')
  assert.equal(out.items[0].stroke, 'none')
  assert.deepEqual(out.dividers, ['M10,0h10'])
  assert.equal(motionDoc(doc, motion, 4).layers[0].visible, false)
  assert.deepEqual(doc, before)
})

test('layer and camera keys both use custom timing without changing the initial pose', () => {
  const ease = [0, 1, 0, 1]
  const motion = {
    tracks: [
      track('arm', [key(0, { ease }), key(8, { x: 80 })]),
      track('camera', [key(0, { ease }), key(8, { y: 40 })]),
    ],
  }
  assert.equal(validMotion(motion, 9), true)
  assert.deepEqual(motionDoc(doc, motion, 1).layers[0].items[0].m, [1, 0, 0, 1, 72, -32])
  assert.deepEqual(layer.items[0].m, [1, 0, 0, 1, 2, 3])
  ease[0] = -1
  assert.equal(validMotion(motion, 9), false)
})

test('a parent rotates its child about the joint before camera zoom and pan', () => {
  const motion = {
    tracks: [
      track('arm', [key(0, { x: 8 })], { parent: 'body' }),
      track('body', [key(0, { rotation: 90, opacity: 50 })], { pivotX: 10, pivotY: 5 }),
      track('camera', [key(0, { x: 2, scale: 200 })]),
    ],
  }
  const out = motionDoc(doc, motion, 0).layers[0]
  assert.deepEqual(
    out.items[0].m.map((n) => Math.round(n)),
    [0, 2, -2, 0, -30, -40],
  )
  assert.equal(out.opacity, 0.4)
})

test('expression layers switch only at keys and follow parent visibility', () => {
  const drawing = { ...doc, layers: [{ ...layer, visible: false }] }
  const motion = {
    tracks: [
      track('arm', [key(0), key(2, { visibility: 'show' })], { parent: 'body' }),
      track('body', [key(0), key(3, { visibility: 'hide' })]),
    ],
  }
  assert.deepEqual(
    [0, 1, 2, 3].map((t) => motionDoc(drawing, motion, t).layers[0].visible),
    [false, false, true, false],
  )
  assert.equal(drawing.layers[0].visible, false)
})

test('hold cuts, insertion and range deletion preserve unaffected camera keys', () => {
  const motion = {
    tracks: [track('camera', [key(0, { ease: 'hold' }), key(2, { x: 20 }), key(6, { x: 30 })])],
  }
  assert.deepEqual(motionDoc(doc, motion, 1), doc)
  assert.equal(motionDoc(doc, motion, 2).layers[0].items[0].m[4], -18)
  const inserted = shiftMotion(motion, 2, 1)
  assert.equal(hasKey(inserted, 'camera', 3), true)
  assert.equal(hasKey(motion, 'camera', 2), true)
  assert.deepEqual(shiftMotion(inserted, 2, -1), motion)
  const shorter = shiftMotion(inserted, 2, -4)
  assert.deepEqual(
    shorter.tracks[0].keys.map((k) => k.index),
    [0, 3],
  )
  assert.equal(shorter.tracks[0].keys[1].x, 30)
})
