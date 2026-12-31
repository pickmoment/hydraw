import test from 'node:test'
import assert from 'node:assert/strict'
import {
  capture,
  changeLength,
  createAnimation,
  editCel,
  frameAt,
  nodeMotion,
  readAnimation,
} from '../src/animation/model.js'
import { project } from '../src/scene/model.js'
import { refresh, setEditPath } from '../src/scene/source.js'
import { penDefaults } from '../src/geometry/pen-style.js'
import { line, layer } from '../src/artwork/shapes.js'
import { maxPoints, progress, validEase } from '../src/animation/easing.js'

const make = (...items) => createAnimation(project({ layers: [layer('paths', ...items)] }))
const draw = (movie, index) => structuredClone(frameAt(movie, index))
const items = (movie, index) => frameAt(movie, index).layers[0].items

test('custom timing solves the time coordinate and stays bounded even for vertical tangents', () => {
  const curve = [0, 1, 0, 1]
  assert.equal(progress(curve, 0.125), 0.875)
  assert.equal(progress(curve, 0), 0)
  assert.equal(progress(curve, 1), 1)
  assert.ok(Math.abs(progress([0.2, 0.2, 0.9, 0.9], 0.31) - 0.31) < 1e-6)
  for (const value of ['custom', [0, 0, 1], [0, 0, 1, 2], [0, 0, 1, NaN], [-1, 1, 1, 1]])
    assert.equal(validEase(value), false)
})

test('variable Bézier controls solve time and preserve legacy crossed cubic handles', () => {
  assert.equal(progress([0, 1], 0.25), 0.75)
  const quartic = [0, 1, 0, 1, 0, 1]
  assert.equal(progress(quartic, 1 / 16), 15 / 16)
  assert.equal(validEase([1, 0, 0, 1]), true)
  const diagonal = Array.from({ length: maxPoints }, (_, i) => [
    (i + 1) / (maxPoints + 1),
    (i + 1) / (maxPoints + 1),
  ]).flat()
  assert.equal(validEase(diagonal), true)
  assert.ok(Math.abs(progress(diagonal, 0.31) - 0.31) < 1e-6)
  for (const bad of [
    [],
    [0.5],
    [0, 0, 1, 1, 0.7, 1],
    [...diagonal, 1, 1],
    [0, 0, 0.3, 1, 1, Infinity],
  ]) {
    assert.equal(validEase(bad), false)
    assert.equal(validEase({ type: 'segments', points: bad }), false)
  }
})

test('multiple straight intervals can include consecutive jumps and reversals', () => {
  const single = { type: 'segments', points: [0.5, 1] }
  assert.equal(progress(single, 0.25), 0.5)
  assert.equal(progress(single, 0.8), 1)
  const ease = { type: 'segments', points: [0.25, 0, 0.25, 0.5, 0.25, 1, 0.5, 0, 0.75, 0, 0.75, 1] }
  assert.equal(validEase(ease), true)
  assert.deepEqual(
    [0, 0.2, 0.25, 0.375, 0.5, 0.6, 0.75, 1].map((t) => progress(ease, t)),
    [0, 0, 1, 0.5, 0, 0, 1, 1],
  )
})

test('straight segments support pauses, reversals and exact vertical steps', () => {
  const ease = { type: 'segments', points: [0.25, 0.75, 0.75, 0.25] }
  assert.deepEqual(
    [0, 0.125, 0.25, 0.5, 0.75, 1].map((t) => progress(ease, t)),
    [0, 0.375, 0.75, 0.5, 0.25, 1],
  )
  const source = make(line('M0 0L20 20'))
  const movie = nodeMotion(source, 0, 0, 8, ease)
  const end = draw(movie, 8)
  end.layers[0].items[0].d = 'M0 0L100 20'
  end.layers[0].items.push({ ...line('M0 0L10 10'), id: 'added' })
  const result = capture(movie, end, 8)
  assert.equal(items(result, 2)[0].d, 'M0 0L80 20')
  assert.equal(items(result, 6)[1].opacity, 0.25)
  const pause = nodeMotion(result, 0, 0, 8, { type: 'segments', points: [0.25, 0.5, 0.75, 0.5] })
  assert.deepEqual(items(pause, 2), items(pause, 6))
  const step = { type: 'segments', points: [0.5, 0, 0.5, 1] }
  assert.equal(progress(step, 0.49999), 0)
  assert.equal(progress(step, 0.5), 1)
  assert.equal(progress({ ...step, points: [0, 0, 0, 1] }, 0), 0)
  assert.equal(progress({ ...step, points: [1, 0, 1, 1] }, 1), 1)
})

test('a teleport switches the entire cel on the first frame at or past its threshold', () => {
  const source = make(line('M0 0L20 20'), line('M20 0L0 20'))
  const movie = nodeMotion(source, 0, 0, 6, { type: 'step', at: 0.5 }, 'cut')
  const end = draw(movie, 6)
  end.layers[0].items[0].m = [1, 0, 0, 1, 80, 10]
  end.layers[0].items[1] = { ...line('M0 0L60 30'), id: 'new' }
  const result = capture(movie, end, 6)
  for (let i = 0; i <= 6; i++)
    assert.deepEqual(items(result, i), i < 3 ? items(source, 0) : end.layers[0].items)
  const later = nodeMotion(result, 0, 0, 6, { type: 'step', at: 0.75 })
  assert.deepEqual(items(later, 4), items(source, 0))
  assert.deepEqual(items(later, 5), end.layers[0].items)
  assert.equal(nodeMotion(later, 0, 0, 6, { type: 'step', at: 0.75 }), later)
  for (const frame of [1, 4]) {
    const edited = draw(result, frame)
    edited.layers[0].items[0].opacity = 0.7
    const split = capture(result, edited, frame)
    for (let i = 0; i <= 6; i++) assert.equal(items(split, i)[1].id, items(result, i)[1].id)
  }
})

test('a jump adds a parabolic lift in drawing coordinates and lands on the unmodified end pose', () => {
  const source = make({ ...line('M0 0L20 20'), m: [2, 0, 0, 2, 0, 100] })
  const movie = nodeMotion(source, 0, 0, 8, { type: 'jump', height: 80 })
  assert.deepEqual(items(movie, 4)[0].m, [2, 0, 0, 2, 0, 20])
  const end = draw(movie, 8)
  end.layers[0].items[0].m[4] = 160
  const moved = capture(movie, end, 8)
  assert.deepEqual(items(moved, 2)[0].m, [2, 0, 0, 2, 40, 40])
  assert.deepEqual(items(moved, 4)[0].m, [2, 0, 0, 2, 80, 20])
  assert.deepEqual(items(moved, 6)[0].m, [2, 0, 0, 2, 120, 40])
  assert.deepEqual(items(moved, 8), end.layers[0].items)
  assert.deepEqual(items(moved, 0)[0].m, [2, 0, 0, 2, 0, 100])
  assert.equal(capture(moved, draw(moved, 4), 4), moved)
  const edited = draw(moved, 2)
  edited.layers[0].items[0].opacity = 0.7
  const split = capture(moved, edited, 2)
  for (let i = 0; i <= 8; i++) assert.deepEqual(items(split, i)[0].m, items(moved, i)[0].m)
})

test('translation, node edits and newly painted opacity share one custom timing curve', () => {
  const source = make({ ...line('M0 0L20 20'), m: [1, 0, 0, 1, -100, 0] })
  const movie = nodeMotion(source, 0, 0, 8, [0, 1, 0, 1], 'fade')
  const end = draw(movie, 8)
  const first = end.layers[0].items[0]
  first.d = 'M0 0L100 20'
  first.m = [1, 0, 0, 1, 60, 80]
  end.layers[0].items.unshift({ ...line('M0 0L10 20'), id: 'added', opacity: 0.8 })
  const result = capture(movie, end, 8)
  const [added, moved] = items(result, 1)
  assert.equal(added.id, 'added')
  assert.equal(added.opacity, 0.8 * 0.875)
  assert.deepEqual(moved.m, [1, 0, 0, 1, 40, 70])
  assert.equal(moved.d, 'M0 0L90 20')
  assert.deepEqual(items(result, 0), items(source, 0))
  assert.deepEqual(items(result, 8), end.layers[0].items)
  assert.equal(capture(result, draw(result, 1), 1), result)
  assert.equal(items(nodeMotion(result, 0, 0, 8, [0, 1, 0, 1], 'cut'), 1).length, 1)
})

test('a blank cel can bring multiple objects in together from any edge', () => {
  const movie = nodeMotion(make(), 0, 0, 4, 'linear', 'left')
  const end = draw(movie, 4)
  end.layers[0].items.push(
    { ...line('M0 0L20 20', 10), id: 'a', m: [2, 0, 0, 2, 110, 50] },
    { ...line('M0 0L20 20', 10), id: 'b', m: [1, 0, 0, 1, 175, 95] },
  )
  const result = capture(movie, end, 4)
  for (const [style, dx, dy] of [
    ['left', -100, 0],
    ['right', 550, 0],
    ['top', 0, -60],
    ['bottom', 0, 430],
  ]) {
    const anim = nodeMotion(result, 0, 0, 4, 'linear', style)
    assert.equal(items(anim, 0).length, 0)
    assert.deepEqual(
      items(anim, 2).map((i) => i.m.slice(4)),
      [
        [110 + dx, 50 + dy],
        [175 + dx, 95 + dy],
      ],
    )
    assert.deepEqual(items(anim, 4), end.layers[0].items)
  }
  const legacy = structuredClone(result)
  delete legacy.tracks[0][1].entrance
  assert.deepEqual(items(legacy, 2), [])
})

test('copy on a hold pins the start and interpolates anchors and handles by item ID', () => {
  const original = make(line('M0 0C10 10 30 10 40 0'), line('M0 0L0 20'))
  const movie = nodeMotion(original, 0, 20, 26, 'linear')
  assert.deepEqual(
    movie.tracks[0].map((c) => c.index),
    [0, 20, 26],
  )
  assert.equal(movie.count, 27)
  const end = draw(movie, 26)
  end.layers[0].items[0].d = 'M0 0C10 30 50 50 60 20'
  end.layers[0].items.reverse()
  const moved = capture(movie, end, 26)
  assert.deepEqual(items(moved, 19), items(original, 0))
  assert.deepEqual(items(moved, 20), items(original, 0))
  assert.equal(items(moved, 23)[0].d, 'M0 0C10 20 40 30 50 10')
  assert.equal(items(moved, 23)[1], items(original, 0)[1])
  assert.deepEqual(items(moved, 26), end.layers[0].items)
  assert.equal(capture(moved, draw(moved, 23), 23), moved)
  assert.equal(nodeMotion(moved, 0, 20, 27, 'smooth'), moved)
  assert.equal(nodeMotion(moved, 0, 26, 600, 'linear'), moved)
  assert.equal(nodeMotion(moved, 0, 20, 24, 'linear'), moved)
  assert.equal(items(nodeMotion(moved, 0, 20, 26, 'in'), 23)[0].d, 'M0 0C10 15 35 20 45 5')
  assert.deepEqual(items(nodeMotion(moved, 0, 20, 26, 'hold'), 23), items(original, 0))
})

test('reusing the same destination after editing its start invalidates the node pairing', () => {
  const movie = nodeMotion(make(line('M0 0L20 20')), 0, 0, 6, 'linear')
  const end = draw(movie, 6)
  const layer = end.layers[0]
  layer.items[0].d = 'M0 0L40 20'
  layer.items.unshift({ ...line('M5 0L10 0'), id: 'under' })
  layer.items.push({ ...line('M0 0L40 10'), id: 'above' })
  const moved = capture(movie, end, 6)
  assert.deepEqual(
    items(moved, 3).map((item) => item.id),
    layer.items.map((item) => item.id),
  )
  assert.equal(items(moved, 3)[1].d, 'M0 0L30 20')
  const start = draw(moved, 0)
  start.layers[0].items[0].d = 'M0 0L60 20'
  const edited = capture(moved, start, 0)
  assert.equal(items(edited, 3)[1].d, 'M0 0L50 20')
  assert.equal(items(moved, 3)[1].d, 'M0 0L30 20')
})

test('unsupported paths hold independently while compatible contours move', () => {
  const original = make(line('M0 0L20 20'), line('M0 0L30 0L30 30Z'), line('M0 0L40 0M0 10L40 10'))
  const movie = editCel(original, 0, 4, 'duplicate')
  const end = draw(movie, 4)
  const [added, opened, pair] = end.layers[0].items
  added.d = 'M0 0L10 20L20 20'
  opened.d = 'M0 0L30 0L30 30'
  pair.d = 'M0 0L80 0M0 10L40 30'
  const changed = capture(movie, end, 4)
  assert.deepEqual(items(changed, 2), items(original, 0))
  const moved = nodeMotion(changed, 0, 0, 4, 'smooth')
  assert.deepEqual(items(moved, 2).slice(0, 2), items(original, 0).slice(0, 2))
  assert.equal(items(moved, 2)[2].d, 'M0 0L60 0M0 10L40 20')
  assert.deepEqual(items(moved, 4), end.layers[0].items)
})

test('editing a generated frame splits the transition and pen outlines follow the spine', () => {
  const pen = {
    ...penDefaults,
    penMode: 'line',
    points: [
      { x: 0, y: 50, p: 0.1 },
      { x: 100, y: 50, p: 0.8 },
    ],
  }
  refresh(pen)
  const movie = nodeMotion(make(pen), 0, 0, 4, 'linear')
  const end = draw(movie, 4)
  setEditPath(end.layers[0].items[0], 'M0 50L100 90')
  const moved = capture(movie, end, 4)
  const middle = draw(moved, 2)
  const item = middle.layers[0].items[0]
  assert.equal(item.spine, 'M0 50L100 70')
  assert.notEqual(item.d, pen.d)
  assert.deepEqual(item.points, pen.points)
  assert.equal(capture(moved, middle, 2), moved)
  setEditPath(item, 'M0 50L100 30')
  const split = capture(moved, middle, 2)
  assert.equal(items(split, 1)[0].spine, 'M0 50L100 40')
  assert.equal(items(split, 3)[0].spine, 'M0 50L100 60')
  assert.equal(items(editCel(split, 0, 2, 'clear'), 2)[0].spine, 'M0 50L100 70')
  assert.equal(items(changeLength(moved, 1, 2), 3)[0].spine, 'M0 50L100 70')
})

test('file round trip retains the transition and rejects unknown easing', (t) => {
  const old = globalThis.CSS
  globalThis.CSS = { supports: () => true }
  t.after(() => {
    globalThis.CSS = old
  })
  const movie = nodeMotion(make(line('M0 0L20 20')), 0, 0, 6, [0.349, 0, 0.666, 1], 'right')
  const data = JSON.parse(JSON.stringify(movie))
  assert.deepEqual(JSON.parse(JSON.stringify(readAnimation(data))), data)
  data.tracks[0][1].entrance = 'unknown'
  assert.throws(() => readAnimation(data))
  data.tracks[0][1].entrance = 'right'
  for (const mode of [
    [0.2, 0.8],
    [0.2, 0.9, 0.3, 0, 0.6, 0.1, 0.85, 1],
    { type: 'segments', points: [0.3, 1, 0.5, 0, 0.5, 1] },
    { type: 'step', at: 0.5 },
    { type: 'jump', height: 100 },
    { type: 'segments', points: [0.5, 0, 0.5, 1] },
  ]) {
    data.tracks[0][1].nodeEase = mode
    assert.deepEqual(JSON.parse(JSON.stringify(readAnimation(data))), data)
  }
  for (const bad of [
    'toString',
    'hold',
    null,
    42,
    ['linear'],
    { type: 'segments', points: [0.6, 0, 0.2, 1] },
    { type: 'segments' },
    { type: 'step', at: 0 },
    { type: 'step', at: 1.1 },
    { type: 'jump', height: -4 },
    { type: 'jump', height: Infinity },
  ]) {
    data.tracks[0][1].nodeEase = bad
    assert.throws(() => readAnimation(data))
  }
})
