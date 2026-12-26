import assert from 'node:assert/strict'
import test from 'node:test'
import paper from 'paper'
import { parts } from './personal-parts.js'
import { layoutPart, materializePart } from '../src/editor/part-layout.js'
import { appendGuides } from '../src/scene/part-groups.js'
import { project } from '../src/scene/model.js'
import { History } from '../src/storage/history.js'
import { openProject } from '../src/storage/project.js'
import { captureSketchElement, penDividers } from '../src/scene/sketch-elements.js'
import {
  exportSketchElements,
  importSketchElements,
  listSketchElements,
  removeSketchElement,
  saveSketchElement,
} from '../src/storage/sketch-elements.js'

paper.setup([1200, 900])
const xy = ({ x, y }) => [x, y]

test('sketch-library packs multiple lines around their own bounds without changing their spacing', () => {
  const sketch = captureSketchElement(['M300 410L500 410', 'M340 410L380 410'])
  assert.deepEqual(sketch.size, { width: 200, height: 1 })
  const lines = sketch.dividers.map((pathData) => new paper.Path({ pathData, insert: false }))
  assert.deepEqual(
    lines.map((line) => xy(line.firstSegment.point)),
    [
      [0, 0.5],
      [40, 0.5],
    ],
  )
  assert.deepEqual(
    lines.map((line) => xy(line.lastSegment.point)),
    [
      [200, 0.5],
      [80, 0.5],
    ],
  )
})

test('sketch-library preserves every centerline node in drawing coordinates and selection order', () => {
  const dividers = penDividers([
    { spine: 'M250 300L380 300L520 300', m: [1, 0, 0, 1, 95, 50] },
    { spine: 'M330 560L475 495L620 430' },
  ])
  const nodes = dividers.map((pathData) =>
    new paper.Path({ pathData, insert: false }).segments.map(({ point }) => xy(point)),
  )
  assert.deepEqual(nodes, [
    [
      [345, 350],
      [475, 350],
      [615, 350],
    ],
    [
      [330, 560],
      [475, 495],
      [620, 430],
    ],
  ])
})

test('sketch-library transforms pen curves and omits dots and painted shapes', () => {
  const source = [
    { d: 'M0 0L10 0L10 10Z' },
    { d: 'M20 30Z', spine: 'M20 30' },
    { d: 'M0 0Z', spine: 'M10 10C20 10 20 25 25 25Z', m: [0, 2, -3, 0, 5, 7] },
  ]
  const before = structuredClone(source)
  const [pathData, ...rest] = penDividers(source)
  assert.equal(rest.length, 0)
  const path = new paper.Path({ pathData, insert: false })
  assert.equal(path.closed, true)
  assert.deepEqual(xy(path.firstSegment.point), [-25, 27])
  assert.deepEqual(xy(path.firstSegment.handleOut), [0, 20])
  assert.deepEqual(xy(path.lastSegment.point), [-70, 57])
  assert.deepEqual(xy(path.lastSegment.handleIn), [0, -10])
  assert.deepEqual(source, before)
})

function storage(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const mock = Object.create({
    getItem(key) {
      return this[key] ?? null
    },
    setItem(key, value) {
      this[key] = value
    },
    removeItem(key) {
      delete this[key]
    },
  })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: mock })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  return mock
}

test('personal parts keep legacy drawings, metadata and exact curve data through a JSON round trip', (t) => {
  const store = storage(t)
  const legacy = {
    name: '별 <창문> & 점선',
    created: 2,
    size: { width: 10, height: 10 },
    dividers: ['M0 0L10 10'],
  }
  store.setItem('hydraw-sketch-element-old', JSON.stringify(legacy))
  store.setItem('hydraw-sketch-element-broken', '{')
  const drawing = captureSketchElement(['M3 10C1.5 22.234554 32 7 10 5Z', 'M11 9L17 15'])
  const part = saveSketchElement('창문', {
    ...drawing,
    category: '집',
    tags: '건물 실내',
    groups: [
      { source: 'w-pane', indices: [0] },
      { source: 'custom', indices: [1] },
    ],
  })
  const before = listSketchElements()
  assert.deepEqual(before, [part, { key: 'old', category: '미분류', tags: '', ...legacy }])
  const backup = exportSketchElements()
  for (const { key } of before) removeSketchElement(key)
  assert.equal(importSketchElements(backup), 2)
  assert.equal(importSketchElements(backup), 0)
  assert.deepEqual(listSketchElements(), before)
  assert.deepEqual(part.dividers, drawing.dividers)
  const changed = JSON.parse(backup)
  changed.parts[0].name = '다른 창문'
  assert.equal(importSketchElements(JSON.stringify(changed)), 1)
  assert.equal(importSketchElements(JSON.stringify(changed)), 0)
  const after = listSketchElements()
  assert.equal(after.length, 3)
  assert.deepEqual(
    after.find(({ key }) => key === part.key),
    part,
  )
})

test('invalid imports and quota errors leave existing personal parts alone', (t) => {
  const store = storage(t)
  const entry = saveSketchElement('리본', captureSketchElement(['M0 0L10 10']))
  const backup = JSON.parse(exportSketchElements())
  const first = { ...entry, key: 'first' }
  const second = { ...entry, key: 'second' }
  const load = (changes) =>
    importSketchElements(JSON.stringify({ ...backup, parts: [first, { ...second, ...changes }] }))
  for (const invalid of [
    { name: ' ' },
    { tags: {} },
    { groups: [{ source: 'custom', indices: [1] }] },
    { category: 4 },
    { size: { width: 0, height: 0 } },
    { created: 'soon' },
    { key: 'first' },
    ...['M0 0L1', 'M0 0L1e999 2', 'M0 0L1 1M0 0', 'M0 0L1,2"/>', 'M0,0Z'].map((d) => ({
      dividers: [d],
    })),
  ])
    assert.throws(() => load(invalid))
  assert.throws(() => importSketchElements(JSON.stringify({ ...backup, version: 2 })))
  assert.deepEqual(listSketchElements(), [entry])
  store.setItem = function (key, value) {
    if (key.endsWith('second')) throw new Error('quota')
    this[key] = value
  }
  assert.throws(() => load({}), /quota/)
  assert.deepEqual(listSketchElements(), [entry])
})

test('every mirrored part survives library capture and a project with compressed divider history', (t) => {
  storage(t)
  // Cover both checkpoints and incremental frames without building a huge project.
  for (let start = 0; start < parts.length; start += 10) {
    const doc = { ...project(), bg: 'none', palette: [] }
    const history = new History(doc)
    for (const part of parts.slice(start, start + 10)) {
      const placement = layoutPart(part, { mirror: true }, doc, { x: 600, y: 450 })
      const placed = materializePart(part, placement)
      appendGuides(doc.layers[0], placed.dividers, placed.parts)
      const sketch = captureSketchElement(placed.dividers)
      const saved = saveSketchElement(part.name, { ...sketch, groups: placed.parts })
      assert.deepEqual(saved.groups, placed.parts)
      assert.ok(history.add(doc))
    }
    const data = JSON.parse(JSON.stringify(history.snapshot()))
    assert.deepEqual(openProject(data).get(), doc)
    data.records.at(-1).frame.layers[0].parts[0].indices[0] = 100000
    assert.throws(() => openProject(data), /부품/)
  }
})
