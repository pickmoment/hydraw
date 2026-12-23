import test from 'node:test'
import assert from 'node:assert/strict'
import { History } from '../src/storage/history.js'
import { openProject } from '../src/storage/project.js'
import { textGeometry } from '../src/text/model.js'

const square = 'M0 0H20V20H0Z'
const blue = '#00f'
const text = {
  size: 16,
  weight: 400,
  spacing: 0,
  lineHeight: 1,
  align: 'left',
  boxWidth: null,
  fontId: 'offline-test',
}
const outline = (value, d) => textGeometry({ ...text, value }, { d, parts: [d], width: 20, height: 20 })
const scene = (...items) => ({
  docId: 'drawing',
  name: 'Storage test',
  width: 400,
  height: 300,
  bg: 'none',
  palette: [blue],
  style: { preset: 'none', grain: 0.24, cel: false },
  layers: [
    {
      id: 'ink',
      name: 'Ink',
      role: 'ink',
      opacity: 1,
      visible: true,
      locked: false,
      blend: 'normal',
      items,
    },
  ],
})
const save = (history) => JSON.parse(JSON.stringify(history.snapshot()))
const shape = (id = 'shape') => ({ id, d: square, fill: blue })

// Node has no CSS.supports. Keep the browser API scoped to these fixtures.
function withColors(run) {
  const previous = globalThis.CSS
  globalThis.CSS = {
    supports: (property, value) => property === 'color' && /^#[\da-f]{3}$/i.test(value),
  }
  try {
    run()
  } finally {
    if (previous) globalThis.CSS = previous
    else delete globalThis.CSS
  }
}

test('v1 undo and redo retain editable source, outline, appearance, cuts, groups and transform', () =>
  withColors(() => {
    const letters = square + 'M4 4V16H16V4Z'
    const item = {
      id: 'label',
      ...outline('O', letters),
      fill: blue,
      stroke: 'none',
      rule: 'nonzero',
      contourFills: [blue, blue],
      patches: [{ d: 'M5 0H20V6H5Z', fill: '#f80' }],
      cuts: ['M0 10H10V12H0Z'],
      m: [0, 2, -2, 0, 30, 40],
      groups: ['inner', 'outer'],
    }
    const pen = {
      ...shape('pen'),
      points: [{ x: 4, y: 8, p: 0.35, tiltX: 22, tiltY: 10, t: 44 }],
      size: 12,
      tip: 'flat',
      smoothing: 0.55,
      erase: false,
      groups: ['outer'],
    }
    const blob = {
      ...shape('blob'),
      balls: [{ x: 4, y: 8, r: 5, ry: 6, angle: 18, shape: 'square', subtract: false }],
      blend: 0.4,
      roundness: 0.8,
    }
    const drawing = scene(item, pen, blob)
    const original = structuredClone(drawing)
    const history = new History(drawing)
    Object.assign(item, outline('I', square))
    delete item.patches
    delete item.contourFills
    const edited = structuredClone(drawing)
    assert.equal(history.add(drawing), true)
    assert.equal(history.items.size, 4)
    history.step(-1)
    const data = save(history.current())
    const reopened = openProject(data)

    assert.equal(data.version, 1)
    assert.equal(data.index, 0)
    assert.deepEqual(reopened.get(), original)
    assert.equal(reopened.add(reopened.get()), false)
    assert.deepEqual(reopened.step(1), edited)
    assert.equal(reopened.add(reopened.get()), false)
    assert.deepEqual(reopened.step(-1), original)

    const sourceEdit = reopened.step(1)
    const sample = sourceEdit.layers[0].items[1].points[0]
    sample.t = 88
    assert.equal(reopened.add(sourceEdit), true)
    sample.t = 99
    assert.equal(reopened.get().layers[0].items[1].points[0].t, 88)
    assert.deepEqual(reopened.step(-1), edited)
  }))

test('derived state cannot create a revision or discard the redo branch', () =>
  withColors(() => {
    const item = { ...shape(), patches: [{ d: square, fill: blue }] }
    const history = new History(scene(item))
    history.add(scene({ ...item, d: 'M0 0H30V30H0Z' }))

    const draft = history.step(-1)
    const stored = draft.layers[0].items[0]
    stored.pathCache = new WeakMap()
    stored.patches[0].probe = () => {}
    draft.palette.memo = { colors: [] }
    draft.layers[0].preview = { pixels: [] }
    draft.style.lookup = new Map()
    draft.view = { scale: 2 }
    assert.equal(history.add(draft), false)
    assert.equal(history.step(1).layers[0].items[0].d, 'M0 0H30V30H0Z')

    history.step(-1)
    draft.name = 'new branch'
    assert.equal(history.add(draft), true)
    assert.equal(history.items.size, 1)
    assert.equal(history.step(1), undefined)
    assert.deepEqual(openProject(save(history)).get(), { ...scene(item), name: 'new branch' })
  }))

test('invalid revisions and attempts to reuse item identity are rejected before history loads', () =>
  withColors(() => {
    const drawing = scene(shape())
    const history = new History(drawing)
    drawing.name = 'redo frame'
    history.add(drawing)
    history.step(-1)

    for (const update of [
      (data) => {
        data.frames[0].layers[0].items[0] = 'missing'
      },
      (data) => {
        data.frames[1].layers[0].items[0] = 'missing'
      },
      (data) => {
        data.frames[1].layers[0].items.push(data.items[0][0])
      },
      (data) => {
        data.frames[1].layers.push({ ...data.frames[1].layers[0], items: [] })
      },
    ]) {
      const data = save(history)
      update(data)
      assert.throws(() => openProject(data), /레이어 정보를 확인해 주세요/)
    }
    for (const update of [
      (data) => {
        data.items.push(data.items[0])
      },
      (data) => {
        data.items[0][1] = null
      },
      (data) => {
        data.items[0][1].m = '100100'
      },
      (data) => {
        data.items[0][1].groups = [12]
      },
      (data) => {
        data.items[0][1].patches = [{ d: square, fill: blue, stroke: false }]
      },
      (data) => {
        data.items[0][1].points = [null]
      },
      (data) => {
        data.items[0][1].balls = [{ x: 2, y: 2, r: '5' }]
      },
    ]) {
      const data = save(history)
      update(data)
      assert.throws(() => openProject(data), /도형 정보를 확인해 주세요/)
    }
  }))

test('legacy eraser entries migrate across undo and redo without editing the input project', () =>
  withColors(() => {
    // The old eraser precedes this shape, so it never affected the shape.
    const history = new History(scene(shape()))
    history.add(scene({ id: 'eraser', d: square, erase: true, fill: '#000' }, shape()))
    const data = save(history)
    const original = structuredClone(data)
    const reopened = openProject(data)

    assert.deepEqual(data, original)
    assert.equal(reopened.items.size, 1)
    assert.deepEqual(reopened.get().layers[0].items, [shape()])
    assert.deepEqual(reopened.step(-1).layers[0].items, [shape()])
    assert.deepEqual(reopened.step(1).layers[0].items, [shape()])
    assert.equal(reopened.add(reopened.get()), false)
  }))
