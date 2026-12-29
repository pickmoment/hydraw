import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AnimationHistory,
  capture,
  changeLength,
  editCel,
  frameAt,
  readAnimation,
} from '../src/animation/model.js'
import { bounce } from '../src/animation/sample.js'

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
