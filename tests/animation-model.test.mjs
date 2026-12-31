import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AnimationHistory,
  capture,
  changeLength,
  editCel,
  frameAt,
  playbackFrames,
  readAnimation,
} from '../src/animation/model.js'
import { bounce, smile } from '../src/animation/sample.js'
import { createOnionSampler, onionLayers } from '../src/animation/onion.js'

test('playback shares holds but always follows layer opacity, camera and drawing changes', () => {
  const movie = smile()
  const frame = playbackFrames(movie)
  assert.equal(frame(6), frame(10))
  assert.notEqual(frame(3), frame(4))
  assert.equal(frame(4), frame(4))
  const key = (index) => ({
    index,
    x: 0,
    y: 0,
    rotation: 0,
    scale: 100,
    opacity: 100,
    tint: 0,
    ease: 'linear',
  })
  const track = (id, changes) => ({
    id,
    pivotX: 0,
    pivotY: 0,
    keys: [key(6), { ...key(10), ...changes }],
  })
  const moving = (tracks) => playbackFrames({ ...movie, motion: { tracks } })
  const fade = moving([track(movie.base.layers[1].id, { opacity: 0 })])
  assert.equal(fade(6).layers[1].opacity, 1)
  assert.equal(fade(8).layers[1].opacity, 0.5)
  const pan = moving([track('camera', { x: 40 })])
  assert.notEqual(pan(6), pan(8))
  assert.equal(pan(8).layers[0].items[0].m[4], -20)
})

test('onion sampling reuses only overlapping frames and invalidates after an endpoint edit', () => {
  const movie = smile()
  const sample = createOnionSampler()
  const range = { before: 2, after: 2, unit: 'frame' }
  const at = (source, index, find) =>
    sample(source, 1, index, range).find((p) => p.cel.index === find).cel
  const before = at(movie, 2, 3)
  assert.equal(at(movie, 3, 3), before)
  const end = structuredClone(frameAt(movie, 6))
  end.layers[1].items[0].opacity = 0
  const edited = capture(movie, end, 6)
  const revised = at(edited, 3, 3)
  assert.notEqual(revised, before)
  assert.equal(revised.items[0].opacity, 0.5)
  assert.equal(at(movie, 3, 3).items[0].opacity, undefined)
  sample(movie, 1, 16, range)
  assert.notEqual(at(movie, 3, 3), before)
})

test('onion layers fall off with distance and stop at timeline edges', () => {
  const movie = bounce()
  const range = { before: 4, after: 2, unit: 'cel' }
  const layers = onionLayers(movie, 2, 2, range)
  assert.deepEqual(
    layers.map((l) => l.cel.index),
    [0, 4, 1, 3],
  )
  assert.ok(layers[0].alpha < layers[2].alpha)
  assert.equal(layers[0].color, layers[2].color)
  assert.notEqual(layers[0].color, layers[1].color)
  assert.deepEqual(onionLayers(movie, 2, 15, { ...range, before: 0 }), [])
})

test('onion skin can inspect interpolated nodes or jump by drawing and skip repeated holds', () => {
  const movie = smile()
  const indices = (index, unit) =>
    onionLayers(movie, 1, index, { before: 2, after: 1, unit }).map((l) => l.cel.index)
  assert.deepEqual(indices(3, 'frame'), [1, 2, 4])
  assert.deepEqual(indices(3, 'cel'), [0, 6])
  assert.deepEqual(indices(9, 'frame'), [])
  assert.deepEqual(indices(9, 'cel'), [0, 12])
})

test('animation changes fork only the modified drawing and follow a layer reorder', () => {
  const movie = bounce()
  const history = new AnimationHistory(movie)
  history.index = 4
  const doc = history.get()
  assert.equal(capture(movie, doc, 4), movie)
  doc.layers[0].name = '풍경'
  doc.layers[2].items[0].fill = '#333333'
  doc.layers.reverse()
  const next = capture(movie, doc, 4)
  assert.equal(next.tracks[2], movie.tracks[0])
  assert.equal(next.tracks[1], movie.tracks[1])
  assert.equal(next.tracks[0][4].items[1], movie.tracks[2][4].items[1])
  assert.equal(frameAt(next, 4).layers[0].items[0].fill, '#333333')
  assert.notEqual(frameAt(movie, 4).layers[2].items[0].fill, '#333333')
  assert.notEqual(frameAt(next, 5).layers[0].items[0].fill, '#333333')
  history.set(next)
  history.index = 13
  history.step(-1)
  assert.equal(history.index, 4)
  assert.equal(history.movie, movie)
  history.step(1)
  assert.equal(history.movie, next)
})

test('insert, shorten and clear have distinct effects on held drawings', () => {
  const movie = bounce()
  const held = changeLength(movie, 2, 1)
  assert.equal(held.count, movie.count + 1)
  assert.equal(frameAt(held, 2).layers[2].items, movie.tracks[2][1].items)
  assert.deepEqual(changeLength(held, 1, -1), movie)
  const empty = editCel(movie, 2, 3, 'blank')
  assert.equal(frameAt(empty, 3).layers[2].items.length, 0)
  const clear = editCel(empty, 2, 3, 'clear')
  assert.deepEqual(frameAt(clear, 3).layers[2], frameAt(movie, 2).layers[2])
  const cut = changeLength(clear, 3, 3 - clear.count)
  assert.ok(cut.tracks.flat().every((c) => c.index < 3))
  assert.equal(changeLength(cut, 3, 600), cut)
})

test('an animation import checks future keys and preserves vector data', (t) => {
  const old = globalThis.CSS
  globalThis.CSS = { supports: () => true }
  t.after(() => {
    globalThis.CSS = old
  })
  const data = JSON.parse(JSON.stringify(bounce()))
  const read = () => readAnimation(data)
  assert.deepEqual(JSON.parse(JSON.stringify(read())), data)
  data.tracks[2].at(-1).index = 600
  assert.throws(read)
  data.tracks[2].at(-1).index = 15
  data.tracks[2].at(-1).items[0].m = [1, 2]
  assert.throws(read)
})

test('changing a photo to work-only protects its earlier and later cels', () => {
  const movie = bounce()
  const photo = { id: 'photo', raster: 'data:image/png;base64,AA==' }
  movie.tracks[0][0].items.push(photo)
  const copy = editCel(movie, 0, 10, 'duplicate')
  const doc = structuredClone(frameAt(copy, 5))
  doc.layers[0].items.at(-1).workOnly = true
  const changed = capture(copy, doc, 5)
  for (const i of [0, 5, 11]) assert.equal(frameAt(changed, i).layers[0].items.at(-1).workOnly, true)
  const frame = playbackFrames(changed)
  for (const i of [0, 5, 11]) assert.ok(!frame(i).layers[0].items.some((item) => item.id === 'photo'))
  assert.equal(photo.workOnly, undefined)
})

test('the example squashes on the ground, with a larger shadow at impact', () => {
  const movie = bounce()
  const ball = movie.tracks[2].map((c) => c.items[0].m)
  assert.ok(ball[0][5] < ball[7][5])
  assert.equal(ball[8][5] + 125 * ball[8][3], 740)
  assert.ok(ball[8][3] < 1)
  assert.ok(movie.tracks[1][8].items[0].opacity > movie.tracks[1][0].items[0].opacity)
})
