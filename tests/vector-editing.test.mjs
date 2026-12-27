import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import {
  copySelection,
  pasteSelection,
  editSelection,
  selectionCount,
  selectedItems,
} from '../src/scene/selection.js'
import { evaluate, recolor } from '../src/scene/object.js'
import { pathPieces } from '../src/scene/path-operations.js'
import { exportSVG } from '../src/io/svg.js'
import { History } from '../src/storage/history.js'
import { openProject } from '../src/storage/project.js'
import { bindKeyboard } from '../src/input/keyboard.js'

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
  }
  t.after(() => delete globalThis.DOMMatrix)
}

const square = (id, x, y, width = 10) => ({
  id,
  d: 'M0 0H10V10H0Z',
  fill: '#2255ee',
  m: [width / 10, 0, 0, 1, x, y],
})
const drawing = (docId, items) => ({
  docId,
  width: 200,
  height: 150,
  name: docId,
  bg: '#ffffff',
  palette: [],
  layers: [
    {
      id: 'ink',
      name: 'ink',
      role: 'ink',
      visible: true,
      locked: false,
      blend: 'normal',
      opacity: 1,
      items,
    },
  ],
})

test('clipboard detaches nested groups, remaps each paste and respects pinned layers', (t) => {
  matrixStub(t)
  const a = square('a', 10, 20),
    b = square('b', 20, 20),
    c = square('c', 30, 20)
  a.groups = b.groups = ['child', 'parent']
  c.groups = ['parent']
  a.gradient = { type: 'radial', angle: 0, end: '#ffffff' }
  const state = { tool: 'transform', doc: drawing('one', [a, b, c]), ids: new Set(['a', 'b', 'c']) }
  assert.ok(copySelection(state))
  a.gradient.end = '#000000'
  state.doc = drawing('two', [])
  state.pin = 'target'
  const target = { ...state.doc.layers[0], id: 'target', role: 'custom', locked: true, items: [] }
  state.doc.layers.push(target)
  assert.equal(pasteSelection(state), false)
  target.locked = false
  assert.ok(pasteSelection(state))
  const [first, second, third] = selectedItems(state)
  assert.deepEqual(target.items, [first, second, third])
  assert.deepEqual(first.m, a.m)
  assert.equal(first.gradient.end, '#ffffff')
  assert.notEqual(first.id, a.id)
  assert.notDeepEqual(first.groups, a.groups)
  assert.deepEqual(first.groups, second.groups)
  assert.equal(third.groups[0], first.groups[1])
  first.gradient.angle = 45
  assert.ok(pasteSelection(state))
  const [again] = selectedItems(state)
  assert.equal(again.gradient.angle, 0)
  assert.notDeepEqual(first.groups, again.groups)
  assert.deepEqual(again.m, [1, 0, 0, 1, 38, 48])
  assert.equal(state.doc.layers[0].items.length, 0)
})

test('top alignment and horizontal distribution survive grouping and pasting into another drawing', (t) => {
  matrixStub(t)
  const items = [square('a', 20, 20), square('b', 40, 30), square('c', 80, 40)]
  const state = {
    tool: 'transform',
    pin: 'ink',
    doc: drawing('one', items),
    ids: new Set(items.map((item) => item.id)),
  }
  assert.ok(editSelection(state, 'align', 'top'))
  assert.ok(editSelection(state, 'distribute', 'x'))
  assert.deepEqual(
    items.map((item) => item.m.slice(4)),
    [
      [20, 20],
      [50, 20],
      [80, 20],
    ],
  )
  assert.ok(editSelection(state, 'group'))
  assert.ok(copySelection(state))
  state.doc = drawing('two', [])
  assert.ok(pasteSelection(state))
  const pasted = selectedItems(state)
  assert.deepEqual(
    pasted.map((item) => item.m),
    items.map((item) => item.m),
  )
  assert.equal(pasted[0].groups.length, 1)
  assert.notDeepEqual(pasted[0].groups, items[0].groups)
  for (const [index, item] of pasted.entries()) {
    assert.notEqual(item.id, items[index].id)
    assert.deepEqual(item.groups, pasted[0].groups)
  }
})

test('alignment and equal edge gaps use transformed group bounds without reordering layers', (t) => {
  matrixStub(t)
  const a = square('a', 10, 20),
    b = square('b', 20, 30),
    c = square('c', 40, 70, 20),
    d = square('d', 110, 100)
  a.groups = b.groups = ['pair']
  const state = { doc: drawing('one', [c, a, d, b]), ids: new Set(['a', 'b', 'c', 'd']) }
  assert.equal(selectionCount(state), 3)
  assert.ok(editSelection(state, 'distribute', 'x'))
  assert.deepEqual(c.m, [2, 0, 0, 1, 60, 70])
  assert.ok(editSelection(state, 'align', 'bottom'))
  assert.deepEqual(
    [a, b, c, d].map((i) => i.m[5]),
    [90, 100, 100, 100],
  )
  assert.deepEqual(selectedItems(state), [c, a, d, b])
  state.ids.delete('d')
  assert.equal(editSelection(state, 'distribute', 'x'), false)
  state.ids.delete('c')
  assert.equal(editSelection(state, 'align', 'left'), false)
})

test('gradient coordinates, SVG, history and project data follow each editable fill', (t) => {
  const previous = globalThis.CSS
  globalThis.CSS = { supports: (_, value) => /^#[0-9a-f]{6}$/i.test(value) }
  t.after(() => {
    if (previous) globalThis.CSS = previous
    else delete globalThis.CSS
  })
  const item = square('a', 10, 20, 20)
  const doc = drawing('one', [item])
  item.gradient = { type: 'linear', end: '#ffcc00', angle: 0 }
  const history = new History(doc)
  const linear = evaluate(item)
  assert.deepEqual(linear.paints[0].gradient.line, [0, 5, 10, 5])
  assert.match(
    exportSVG(doc),
    /linearGradient id="gradient1" gradientUnits="userSpaceOnUse" x1="0" y1="5" x2="10" y2="5"/,
  )
  item.gradient = { ...item.gradient, type: 'radial' }
  assert.ok(history.add(doc))
  assert.deepEqual(evaluate(item).paints[0].gradient.line, [5, 5, 5])
  assert.deepEqual(pathPieces(item, false)[0].gradient, item.gradient)
  const svg = exportSVG(doc)
  assert.match(svg, /radialGradient id="gradient1" gradientUnits="userSpaceOnUse" cx="5" cy="5" r="5"/)
  assert.match(svg, /fill="url\(#gradient1\)"/)
  const data = structuredClone(history.snapshot())
  const restored = openProject(data)
  assert.deepEqual(restored.get(), doc)
  assert.equal(restored.step(-1).layers[0].items[0].gradient.type, 'linear')
  data.records[0].items[0][1].gradient.end = 'url(#bad)'
  assert.throws(() => openProject(data), /도형/)
  recolor(item, '#111111')
  assert.equal(evaluate(item).paints[0].gradient, undefined)
})

test('deletion keys edit only explicit selections or the active Bezier curve', (t) => {
  const actions = []
  let down
  const oldDocument = globalThis.document,
    oldWindow = globalThis.window
  globalThis.document = {
    addEventListener: (_, callback) => (down = callback),
    querySelector: () => ({ open: false }),
    getElementById: () => null,
  }
  globalThis.window = { addEventListener() {} }
  t.after(() => {
    if (oldDocument) globalThis.document = oldDocument
    else delete globalThis.document
    if (oldWindow) globalThis.window = oldWindow
    else delete globalThis.window
  })
  const state = { tool: 'pen', keys: {}, ids: new Set(['hidden']) }
  bindKeyboard({ state, text: {}, isDragging: () => false, action: (key) => actions.push(key) })
  const press = (key, ctrlKey = false, altKey = false) =>
    down({ key, ctrlKey, altKey, preventDefault() {}, target: { matches: () => false } })
  press('Delete')
  press('Backspace')
  press('d', true)
  press('g', true)
  state.curve = {}
  press('Backspace')
  state.curve = null
  state.tool = 'transform'
  press('ArrowLeft', false, true)
  press('d', true)
  press('Delete')
  press('c', true)
  state.clipboard = {}
  press('v', true)
  assert.deepEqual(actions, ['undo', 'duplicate', 'delete', 'copy', 'paste'])
})
