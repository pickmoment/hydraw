import test from 'node:test'
import assert from 'node:assert/strict'
import { Drawings } from '../src/storage/drawings.js'
import { History } from '../src/storage/history.js'
import { openProject, validateFrame, validateItems } from '../src/storage/project.js'

const scene = (docId) => ({
  docId,
  name: docId,
  width: 800,
  height: 600,
  bg: 'none',
  palette: [],
  style: {},
  layers: [{ id: 'ink', name: '잉크', items: [] }],
})
const stroke = (id) => ({ id: String(id), d: 'M0 0L' + id + ' 1' })
const reload = (history) =>
  History.restore(structuredClone(history.records), history.index, validateItems, validateFrame)

test('append-only drawing stores linear references and exports full v1 frames', () => {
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
  const portable = openProject(restored.snapshot())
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
    if (i === 6) doc.layers.push({ id: 'top', name: '위', items: [stroke(30)] })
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

test('library import is atomic, rekeys copies and preserves independent redo branches', () => {
  const drawings = new Drawings(scene('a'))
  const b = drawings.create(scene('b'))
  b.layers[0].items.push(stroke(2))
  drawings.add(b)
  drawings.step(-1)
  const backup = drawings.snapshot()
  const broken = structuredClone(backup)
  broken.library.drawings[0].frames = []
  assert.throws(() => drawings.importBackup(broken))
  assert.deepEqual(drawings.snapshot(), backup)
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

test('legacy restore isolates an invalid active drawing, sibling and ordering metadata', () => {
  const drawings = new Drawings(scene('a'))
  drawings.create(scene('b'))
  drawings.create(scene('c'))
  const backup = drawings.snapshot()
  backup.frames = []
  backup.library.drawings.push(null)
  backup.library.order = 'invalid'
  assert.throws(() => new Drawings(null, backup))
  const recovered = new Drawings(null, backup, true)
  assert.equal(recovered.damaged, true)
  assert.deepEqual(
    recovered.list().map((item) => item.id),
    ['b', 'a'],
  )
  assert.equal(recovered.id(), 'a')
  assert.equal(new Drawings(null, recovered.snapshot()).damaged, false)
})
