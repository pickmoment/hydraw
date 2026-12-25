import test from 'node:test'
import assert from 'node:assert/strict'
import { Drawings } from '../src/storage/drawings.js'
import { History } from '../src/storage/history.js'
import { openProject, restoreHistory } from '../src/storage/project.js'

const layer = (id, items = []) => ({
  id,
  name: id,
  role: 'ink',
  opacity: 1,
  visible: true,
  locked: false,
  blend: 'normal',
  items,
})
const scene = (docId) => ({
  docId,
  name: docId,
  width: 800,
  height: 600,
  bg: 'none',
  palette: [],
  layers: [layer('ink')],
})
const stroke = (id) => ({ id: String(id), d: 'M0 0L' + id + ' 1' })
const reload = (history) => restoreHistory(structuredClone(history.records), history.index)

test('append-only drawings store and export a linear number of references', () => {
  const doc = scene('ink')
  const history = new History(doc)
  for (let i = 1; i <= 512; i++) {
    doc.layers[0].items.push(stroke(i))
    history.add(doc)
  }
  assert.equal(history.records.flatMap((r) => r.items).length, 512)
  assert.ok(history.records.reduce((n, r) => n + r.frame.layers[0].items.length, 0) <= 512 * 3)
  history.step(-1)
  const restored = reload(history)
  const exported = JSON.parse(JSON.stringify(restored.snapshot()))
  assert.deepEqual(exported.records, history.records)
  const portable = openProject(exported)
  for (const index of [0, 1, 8, 127, 128, 341, 510, 511, 512]) {
    const expected = doc.layers[0].items.slice(0, index)
    assert.deepEqual(restored.get(index).layers[0].items, expected)
    assert.deepEqual(portable.get(index), restored.get(index))
  }
  assert.deepEqual(restored.step(1), doc)
  assert.equal(portable.index, 511)
})

test('middle splices, layer moves and undo branches survive log replay', () => {
  const doc = scene('ink')
  doc.layers[0].items = [1, 2, 3, 4].map(stroke)
  const history = new History(doc)
  const expected = [structuredClone(doc)]
  for (let i = 5; i < 25; i++) {
    doc.layers.find((l) => l.id === 'ink').items.splice(1, 1, stroke(i))
    if (i === 6) doc.layers.push(layer('top', [stroke(30)]))
    if (i === 7) doc.layers[0].items.push(doc.layers[1].items.pop())
    if (i === 9) doc.layers[1].items.push(doc.layers[0].items.pop())
    if (i === 10) doc.layers.reverse()
    if (i === 19) doc.layers.shift()
    history.add(doc)
    expected.push(structuredClone(doc))
  }
  const restored = reload(history)
  for (const [index, original] of expected.entries()) assert.deepEqual(restored.get(index), original)
  restored.step(-1)
  const branch = restored.step(-1)
  branch.layers[0].items.pop()
  restored.add(branch)
  const reopened = reload(restored)
  assert.deepEqual(reopened.get(), branch)
  assert.equal(reopened.step(1), undefined)
  assert.equal(
    [...reopened.items.values()].some((item) => item.id === '23'),
    false,
  )
})

test('a single-file import gets its own identity, cursor and redo branch', () => {
  const drawings = new Drawings(scene('first'))
  const doc = drawings.create(scene('second'))
  doc.layers[0].items.push(stroke(1))
  drawings.add(doc)
  drawings.step(-1)
  const saved = drawings.history.snapshot()
  const copy = drawings.import(openProject(saved))
  assert.notEqual(copy.docId, 'second')
  assert.equal(drawings.history.index, 0)
  assert.deepEqual(drawings.step(1), { ...doc, docId: copy.docId })
  assert.deepEqual(drawings.get('second'), scene('second'))
  assert.deepEqual(drawings.get('first'), scene('first'))
})

test('library import is atomic, rekeys copies and preserves independent redo branches', () => {
  const drawings = new Drawings(scene('a'))
  const b = drawings.create(scene('b'))
  b.layers[0].items.push(stroke(2))
  drawings.add(b)
  drawings.step(-1)
  const backup = drawings.snapshot()
  for (const change of [
    (data) => (data.version = 1),
    (data) => (data.drawings[1].records = []),
    (data) => data.drawings.push(data.drawings[0]),
    (data) => (data.trail = ['a']),
    (data) => data.trail.push('b'),
    (data) => data.trail.push('missing'),
    (data) => (data.active = 'missing'),
  ]) {
    const broken = structuredClone(backup)
    change(broken)
    assert.throws(() => drawings.importBackup(broken))
    assert.deepEqual(drawings.snapshot(), backup)
  }
  const copy = drawings.importBackup(backup)
  assert.notEqual(copy.docId, 'b')
  assert.equal(drawings.list().length, 4)
  assert.deepEqual(drawings.step(1).layers, b.layers)
  assert.equal(drawings.get('b').layers[0].items.length, 0)
  const duplicate = drawings.duplicate('b')
  assert.equal(duplicate.name, 'b 복사본')
  assert.deepEqual(drawings.step(1).layers, b.layers)
  assert.equal(
    drawings.list().every((entry) => entry.modified > 0),
    true,
  )
  assert.equal(drawings.get('b').name, 'b')
})

test('all steps require dimensions and one drawing ID, including redo', () => {
  const doc = scene('a')
  const h = new History(doc)
  h.add({ ...doc, width: 320, height: 480 })
  h.step(-1)
  const data = h.snapshot()
  assert.equal(openProject(data).step(1).width, 320)
  for (const change of [
    (d) => (d.version = 1),
    (d) => (d.index = -1),
    (d) => (d.index = 2),
    (d) => delete d.records[0].frame.docId,
    (d) => (d.records[1].frame.docId = 'other'),
    (d) => delete d.records[1].frame.width,
    (d) => delete d.records[1].frame.height,
    (d) => (d.records[1].frame.height = 4097),
    (d) => (d.records[0].frame.layers[0].patch = [0, 0]),
  ]) {
    const invalid = structuredClone(data)
    change(invalid)
    assert.throws(() => openProject(invalid))
  }
})

test('patches cannot hide invalid references, duplicate identities or a broken checkpoint', () => {
  const doc = scene('ink')
  const h = new History(doc)
  for (let i = 1; i <= 4; i++) {
    doc.layers[0].items.push(stroke(i))
    h.add(doc)
  }
  h.step(-1)
  for (const edit of [
    (records) => (records[3].frame.layers[0].patch = [1, 2]),
    (records) => (records[3].frame.layers[0].patch = [-1, 0]),
    (records) => (records[3].frame.layers[0].patch = [0]),
    (records) => (records[3].frame.layers[0].id = 'other'),
    (records) => records[3].frame.layers[0].items.push(records[4].items[0][0]),
    (records) => (records[3].items[0][1].id = '1'),
    (records) => (records[4].frame.layers[0].patch = [3, 0]),
  ]) {
    const data = structuredClone(h.snapshot())
    edit(data.records)
    assert.throws(() => openProject(data))
  }
})
