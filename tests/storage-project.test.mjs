import test from 'node:test'
import assert from 'node:assert/strict'
import { presetPen } from '../src/geometry/pen-style.js'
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
  board: { kind: 'canvas', strength: 0.6, scale: 1, angle: 315, shadow: 0.45 },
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

test('material settings and global and local looks survive edits, undo and project import', () =>
  withColors(() => {
    const coat = {
      fill: blue,
      medium: 'ink',
      strength: 0.8,
      character: 0.75,
      grainAngle: 35,
      grainScale: 1.5,
      look: 'cel',
      lookStrength: 0.4,
    }
    const obj = {
      ...shape(),
      ...coat,
      bucket: true,
      underpaint: [{ ...coat, medium: 'charcoal' }],
      patches: [{ ...coat, d: square }],
    }
    const doc = { ...scene(obj), look: 'storybook', lookStrength: 0.55 }
    const history = new History(doc)
    doc.lookStrength = 0.7
    assert.ok(history.add(doc))
    obj.patches[0].grainAngle = 75
    assert.ok(history.add(doc))
    const data = save(history)
    const restored = openProject(data)
    assert.deepEqual(restored.get(), doc)
    assert.equal(restored.step(-1).layers[0].items[0].patches[0].grainAngle, 35)
    assert.equal(restored.step(-1).lookStrength, 0.55)
    for (const invalid of [
      { look: 'missing' },
      { lookStrength: 2 },
      { grainAngle: -10 },
      { grainScale: 0 },
    ]) {
      const copy = structuredClone(data)
      Object.assign(copy.records[0].items[0][1].underpaint[0], invalid)
      assert.throws(() => openProject(copy), /도형/)
    }
    data.records[1].frame.look = 'bad'
    assert.throws(() => openProject(data), /프로젝트/)
  }))

test('active layer changes reference valid layers on both sides of a history step', () =>
  withColors(() => {
    const doc = scene()
    const history = new History(doc)
    doc.layers.push({ ...doc.layers[0], id: 'new', items: [] })
    history.add(doc, ['ink', 'new'])
    const data = save(history)
    assert.deepEqual(save(openProject(data)).records[1].layerChange, ['ink', 'new'])
    for (const pair of [['new', 'ink'], ['ink', 'missing'], ['ink']]) {
      data.records[1].layerChange = pair
      assert.throws(() => openProject(data), /레이어 변경 기록/)
    }
  }))

test('older figure projects retain only their placed curves through undo and resave', () =>
  withColors(() => {
    const drawing = scene()
    const history = new History(drawing)
    drawing.layers[0].dividers = [square, 'M1 1L3 4']
    history.add(drawing)
    const data = save(history)
    data.records[1].frame.dividers = data.records[1].frame.layers[0].dividers
    delete data.records[1].frame.layers[0].dividers
    data.records[1].frame.figures = [
      { start: 1, count: 1, m: [1, 0, 0, 1, 30, 50], mode: 'volume', rig: { preset: 'standing' } },
    ]
    const restored = openProject(data)
    assert.deepEqual(restored.get(), drawing)
    assert.equal(restored.step(-1).layers[0].dividers, undefined)
    assert.deepEqual(restored.step(1).layers[0].dividers, drawing.layers[0].dividers)
    assert.equal(save(restored).records[1].frame.figures, undefined)
  }))

test('legacy guides follow the base role and survive later layer edits without duplication', () =>
  withColors(() => {
    const drawing = scene(shape())
    drawing.layers.push({ ...drawing.layers[0], id: 'rough', role: 'base', items: [] })
    const data = save(new History(drawing))
    data.records[0].frame.dividers = [square]
    const history = openProject(data)
    const doc = history.get()
    assert.equal(doc.layers[0].dividers, undefined)
    assert.deepEqual(doc.layers[1].dividers, [square])
    doc.layers[0].dividers = ['M20 20L40 40']
    history.add(doc)
    const saved = save(history)
    assert.ok(saved.records.every(({ frame }) => !frame.dividers))
    const reopened = openProject(saved)
    assert.deepEqual(reopened.get(), doc)
    assert.equal(reopened.step(-1).layers[0].dividers, undefined)
    assert.deepEqual(reopened.step(1).layers[1].dividers, [square])
    saved.records[1].frame.layers[0].dividers = ['invalid']
    assert.throws(() => openProject(saved))
  }))

test('eraser edges keep one width and opacity per cut across history', () =>
  withColors(() => {
    const edge = { fade: 8, remaining: 0.2 }
    const drawing = scene({ ...shape(), cuts: [square], cutEdges: [edge] })
    const history = new History(drawing)
    edge.remaining = 0.6
    assert.equal(history.add(drawing), true)
    const reopened = openProject(save(history))
    assert.deepEqual(reopened.get(), drawing)
    assert.equal(reopened.step(-1).layers[0].items[0].cutEdges[0].remaining, 0.2)
    for (const cutEdges of [[], [edge, edge], [{ ...edge, fade: -1 }], [{ ...edge, remaining: 1.1 }]]) {
      const data = save(history)
      data.records[0].items[0][1].cutEdges = cutEdges
      assert.throws(() => openProject(data), /도형 정보를 확인해 주세요/)
    }
  }))

test('brush strokes and fill edges are validated and restored on both shapes and patches', () =>
  withColors(() => {
    const settings = {
      offset: -12,
      fade: 14,
      edgeAlpha: 0.42,
      touches: [
        {
          points: [
            { x: 2, y: 3 },
            { x: 6, y: 4 },
          ],
          width: 5,
          strength: 0.33,
          clip: square,
        },
      ],
    }
    const drawing = scene({
      ...shape(),
      ...settings,
      patches: [{ d: square, fill: blue, ...structuredClone(settings) }],
    })
    const history = new History(drawing)
    const original = structuredClone(drawing)
    drawing.layers[0].items[0].patches[0].touches[0].strength = 0.55
    assert.equal(history.add(drawing), true)
    const reopened = openProject(save(history))
    assert.deepEqual(reopened.get(), drawing)
    assert.deepEqual(reopened.step(-1), original)
    for (const change of [
      { fade: -1 },
      { edgeAlpha: 2 },
      { offset: 33 },
      { coatOpacity: 0 },
      { underpaint: [{ fill: blue, coatOpacity: 1.2 }] },
      { underpaint: [{ fill: blue, medium: 'watercolor' }] },
      { touches: [{ ...settings.touches[0], width: 0 }] },
      { touches: [{ ...settings.touches[0], strength: 2 }] },
      { touches: [{ ...settings.touches[0], points: [{ x: 1, y: 2 }] }] },
      { touches: [{ ...settings.touches[0], points: [] }] },
    ]) {
      const data = save(history)
      Object.assign(data.records[0].items[0][1].patches[0], change)
      assert.throws(() => openProject(data), /도형 정보를 확인해 주세요/)
    }
  }))

test('undo and redo retain editable source, outline, appearance, cuts, groups and transform', () =>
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
      ...presetPen('flat'),
      spine: 'M4 8',
      penMode: 'free',
      smoothing: 0.55,
      groups: ['outer'],
    }
    const drawing = scene(item, pen, shape('circle'))
    const original = structuredClone(drawing)
    const history = new History(drawing)
    Object.assign(item, outline('I', square))
    delete item.patches
    delete item.contourFills
    const edited = structuredClone(drawing)
    assert.equal(history.add(drawing), true)
    assert.equal(history.items.size, 4)
    history.step(-1)
    const data = save(history)
    const reopened = openProject(data)

    assert.equal(data.version, 2)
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
    draft.board.lookup = new Map()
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

test('board and individual face media are validated through the undo history', () =>
  withColors(() => {
    const doc = scene({
      ...shape(),
      medium: 'marker',
      strength: 0.8,
      patches: [{ d: square, fill: blue, medium: 'watercolor', strength: 0.7 }],
    })
    const history = new History(doc)
    doc.board.scale = 1.5
    doc.layers[0].items[0].patches[0].strength = 0.25
    history.add(doc)
    const reopened = openProject(save(history))
    assert.deepEqual(reopened.get(), doc)
    const prior = reopened.step(-1)
    assert.equal(prior.board.scale, 1)
    assert.equal(prior.layers[0].items[0].patches[0].strength, 0.7)
    for (const edit of [
      (data) => (data.records[0].frame.board.kind = 'bad'),
      (data) => (data.records[0].frame.board.scale = 0),
      (data) => (data.records[0].items[0][1].medium = 'bad'),
      (data) => (data.records[0].items[0][1].patches[0].strength = 2),
    ]) {
      const data = save(history)
      edit(data)
      assert.throws(() => openProject(data))
    }
  }))

test('invalid revisions and attempts to reuse item identity are rejected before history loads', () =>
  withColors(() => {
    const drawing = scene(shape())
    const history = new History(drawing)
    drawing.name = 'redo frame'
    history.add(drawing)
    history.step(-1)

    const snapshot = save(history)
    for (const update of [
      ([start]) => (start.frame.layers[0].items[0] = 'missing'),
      ([, redo]) => (redo.frame.layers[0].items[0] = 'missing'),
      ([start, redo]) => redo.frame.layers[0].items.push(start.items[0][0]),
      ([, redo]) => redo.frame.layers.push({ ...redo.frame.layers[0], items: [] }),
    ]) {
      const data = structuredClone(snapshot)
      update(data.records)
      assert.throws(() => openProject(data), /레이어 정보를 확인해 주세요/)
    }
    for (const update of [
      (items) => items.push(items[0]),
      (items) => items.push(['unused', shape('unused')]),
      (items) => (items[0][1] = null),
      (items) => (items[0][1].m = '100100'),
      (items) => (items[0][1].groups = [12]),
      (items) => (items[0][1].patches = [{ d: square, fill: blue, stroke: false }]),
      (items) => (items[0][1].points = [{ x: 1, y: 1 }]),
      (items) => (items[0][1].size = '5'),
      (items) => (items[0][1].erase = true),
    ]) {
      const data = structuredClone(snapshot)
      update(data.records[0].items)
      assert.throws(() => openProject(data), /도형 정보를 확인해 주세요/)
    }
  }))

test('pen strokes require complete settings, a centerline and valid samples', () =>
  withColors(() => {
    const pen = {
      ...shape(),
      ...presetPen('round'),
      smoothing: 0.55,
      penMode: 'free',
      spine: 'M4 8',
      points: [{ x: 4, y: 8 }],
    }
    const history = new History(scene(pen))
    for (const update of [
      (item) => delete item.spine,
      (item) => delete item.penStyle,
      (item) => delete item.penStyle.grain,
      (item) => (item.penStyle.nibAngle = 181),
      (item) => (item.tip = 'invalid'),
      (item) => (item.points = []),
      (item) => (item.points = [null]),
    ]) {
      const data = save(history)
      update(data.records[0].items[0][1])
      assert.throws(() => openProject(data), /도형/)
    }
  }))
