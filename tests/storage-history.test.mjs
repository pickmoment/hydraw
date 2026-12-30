import test from 'node:test'
import assert from 'node:assert/strict'
import { penDefaults } from '../src/geometry/pen-style.js'
import { timeline } from '../src/movie/timeline.js'
import { Drawings } from '../src/storage/drawings.js'
import { History } from '../src/storage/history.js'
import { tilePNG } from '../src/storage/tile-png.js'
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

test('pen revisions share stable geometry across backups, redo and branches', () => {
  const doc = scene('revisions')
  const pen = {
    ...penDefaults,
    id: 'one',
    penMode: 'free',
    d: 'M0 0' + 'L1 2'.repeat(48),
    spine: 'M0 0' + 'L2 3'.repeat(50),
    points: Array.from({ length: 120 }, (_, x) => ({ x, y: x + 1, p: 0.5 })),
  }
  doc.layers[0].items.push(pen)
  const drawings = new Drawings(doc)
  const h = drawings.history
  const original = structuredClone(doc)
  for (let i = 0; i < 10; i++) {
    pen.opacity = 0.2 + i / 20
    h.add(doc)
  }
  const data = JSON.parse(JSON.stringify(h.snapshot()))
  assert.ok(JSON.stringify(data).length < JSON.stringify(doc).length * 4)
  assert.equal(data.records[1].items[0][1].points, null)
  assert.equal(
    h.items.get(h.records[1].items[0][0]).points,
    h.items.get(h.records[0].items[0][0]).points,
  )
  const reopened = openProject(data)
  assert.deepEqual(reopened.get(0), original)
  assert.deepEqual(reopened.get(), doc)
  assert.deepEqual(timeline(reopened).final, doc)
  const branch = reopened.step(-1)
  branch.layers[0].items[0].points[10].x = 8
  reopened.add(branch)
  assert.deepEqual(reload(reopened).get(), branch)
  assert.deepEqual(reopened.get(0), original)
  const backup = JSON.parse(JSON.stringify(drawings.snapshot()))
  assert.deepEqual(drawings.importBackup(backup).layers, doc.layers)
  data.index = 0
  data.records[2].items[0][2] = data.records[0].items[0][0]
  assert.throws(() => openProject(data))
})

test('studio tile and oil relief differences are lossless and checked even after undo', () => {
  const doc = scene('tiles')
  const rgba = Uint8ClampedArray.from({ length: 64 * 64 * 4 }, (_, i) =>
    i % 4 === 3 ? 255 : Math.floor(127 + 126 * Math.sin(i * i)),
  )
  const tile = {
    ...stroke(1),
    wash: true,
    rasterWidth: 64,
    rasterHeight: 64,
    raster: tilePNG(rgba, 64, 64),
  }
  const relief = new Uint8Array(128 * 64 * 4)
  relief.set(rgba)
  tile.relief = tilePNG(relief, 128, 64)
  doc.layers[0].items.push(tile)
  const h = new History(doc)
  const original = structuredClone(doc)
  for (let i = 1; i <= 4; i++) {
    rgba[4 * i] ^= 87
    relief[8 * i] ^= 13
    tile.raster = tilePNG(rgba, 64, 64)
    tile.relief = tilePNG(relief, 128, 64)
    h.add(doc)
  }
  const copy = JSON.parse(JSON.stringify(h.snapshot()))
  for (const { items } of copy.records.slice(1)) {
    const delta = items[0][1]
    assert.ok(delta.raster.xor.length < 250 && delta.relief.xor.length < 250)
  }
  const restored = openProject(copy)
  assert.deepEqual(restored.get(), doc)
  assert.deepEqual(restored.get(0), original)
  assert.deepEqual(timeline(restored).final, doc)
  assert.deepEqual(reload(restored).get(), doc)
  for (const key of ['raster', 'relief']) {
    const invalid = structuredClone(copy)
    invalid.index = 0
    invalid.records.at(-1).items[0][1][key].check ^= 1
    assert.throws(() => openProject(invalid))
  }
})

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

test('history reuses unchanged pen samples and records in-place edits to every sample field', () => {
  const doc = scene('pen')
  const sample = { x: 1, y: 1, p: 0.4, tiltX: 3, tiltY: 5, t: 16 }
  const pen = {
    ...stroke(1),
    ...penDefaults,
    spine: 'M0 0L1 1',
    penMode: 'free',
    points: [{ x: 0, y: 0 }, sample],
  }
  doc.layers[0].items.push(pen)
  const history = new History(doc)

  doc.layers[0].items.push(stroke(2))
  assert.ok(history.add(doc))
  assert.deepEqual(
    history.records[1].items.map(([, item]) => item.id),
    ['2'],
  )

  const earlier = structuredClone(doc)
  for (const [field, value] of Object.entries({ x: 5, y: 6, p: 0.7, tiltX: -10, tiltY: 12, t: 24 })) {
    sample[field] = value
    assert.ok(history.add(doc), field)
    assert.equal(history.add(doc), false, field)
  }
  delete sample.tiltY
  assert.ok(history.add(doc))

  const restored = reload(history)
  assert.deepEqual(restored.get(1), earlier)
  assert.deepEqual(restored.get(), doc)
  const previous = restored.step(-1)
  assert.equal(previous.layers[0].items[0].points[1].tiltY, 12)
  assert.equal(restored.add(previous), false)
  assert.deepEqual(restored.step(1), doc)
})

test('append-only dividers stay compact across checkpoints, file import and random seeks', () => {
  const doc = scene('ink')
  const history = new History(doc)
  const paths = (doc.layers[0].dividers = [])
  for (let i = 1; i <= 400; i++) {
    paths.push('M' + String(i).padStart(3, '0') + ' 0H10' + 'L1 1'.repeat(100))
    history.add(doc)
  }
  const stored = history.records.reduce((n, r) => n + (r.frame.layers[0].dividers?.length ?? 0), 0)
  assert.ok(stored <= paths.length * 3)
  history.step(-1)
  const json = JSON.stringify(history.snapshot())
  assert.ok(Buffer.byteLength(json) < 600000)
  const restored = openProject(JSON.parse(json))
  assert.deepEqual(restored.records, history.records)
  for (const index of [399, 256, 255, 3, 0, 1, 400, 127, 256, 398]) {
    restored.seek(index)
    assert.deepEqual(restored.get().layers[0].dividers, index ? paths.slice(0, index) : undefined)
  }
  assert.deepEqual(restored.step(1).layers[0].dividers, paths.slice(0, -1))
  assert.deepEqual(restored.step(1), doc)
  assert.equal(JSON.stringify(restored.snapshot().records), JSON.stringify(history.records))
})

test('divider and item edits replay independently through backup, movie playback and undo branches', () => {
  const doc = scene('ink')
  const drawings = new Drawings(doc)
  const ink = doc.layers[0]
  const expected = [structuredClone(doc)]
  function save() {
    assert.ok(drawings.add(doc))
    expected.push(structuredClone(doc))
  }
  ink.dividers = [1, 2, 3, 4].map((id) => stroke(id).d)
  save()
  ink.items.push(stroke(1))
  save()
  ink.items.push(stroke(2))
  ink.dividers.splice(1, 2, stroke(5).d)
  save()
  assert.deepEqual(drawings.history.records[3].frame.layers[0].patch, [1, 0, 1, 2])
  doc.layers.push({ ...layer('top'), dividers: [stroke(6).d] })
  save()
  doc.layers[1].dividers.push(ink.dividers.splice(1, 1)[0])
  save()
  ink.items = [stroke(7)]
  save()
  doc.layers.reverse()
  save()
  delete ink.dividers
  save()
  delete doc.layers[0].dividers
  save()

  drawings.step(-1)
  const backup = JSON.parse(JSON.stringify(drawings.snapshot()))
  drawings.importBackup(backup)
  const h = drawings.history
  const movie = timeline(h)
  assert.deepEqual(movie.frameAt(240 + 3 * 480).doc.layers, expected[3].layers)
  assert.deepEqual(movie.final.layers, expected[8].layers)
  assert.deepEqual(h.step(1).layers, expected[9].layers)
  for (const frame of expected.slice(0, -1).reverse()) assert.deepEqual(h.step(-1).layers, frame.layers)
  h.seek(5)
  const branch = h.get()
  branch.layers[0].dividers.push(stroke(8).d)
  h.add(branch)
  const restored = reload(h)
  assert.deepEqual(restored.get(), branch)
  assert.equal(restored.step(1), undefined)
  assert.deepEqual(restored.step(-1).layers, expected[5].layers)
})

test('legacy v2 frame and layer guides compact on import and accept later edits', () => {
  const doc = scene('ink')
  const history = new History(doc)
  for (let i = 1; i <= 5; i++) {
    doc.layers[0].items.push(stroke(i))
    history.add(doc)
  }
  const legacy = structuredClone(history.snapshot())
  for (const [step, { frame }] of legacy.records.entries()) {
    if (step) (step < 4 ? frame : frame.layers[0]).dividers = [stroke(1).d, stroke(step).d]
  }
  const restored = openProject(legacy)
  assert.deepEqual(restored.records[3].frame.layers[0].patch, [2, 0, 1, 1])
  assert.deepEqual(restored.records[5].frame.layers[0].dividers, [stroke(5).d])
  const next = restored.get()
  next.layers[0].dividers.push(stroke(6).d)
  restored.add(next)
  // IndexedDB keeps already committed records and appends just the new step.
  const mixed = restoreHistory([...legacy.records, restored.records[6]], 6)
  assert.deepEqual(mixed.get(), next)
  assert.deepEqual(mixed.step(-1).layers[0].dividers, [stroke(1).d, stroke(5).d])
  assert.deepEqual(reload(mixed).step(1), next)
})

test('divider patches reject invalid paths, ranges, layer changes and checkpoints even in redo', () => {
  const doc = scene('ink')
  const history = new History(doc)
  doc.layers[0].dividers = []
  for (let i = 1; i <= 4; i++) {
    doc.layers[0].dividers.push(stroke(i).d)
    history.add(doc)
  }
  history.seek(2)
  for (const edit of [
    (layer) => (layer.patch = [0, 0, 1]),
    (layer) => (layer.patch = [0, 0, 1, 0, 0]),
    (layer) => (layer.patch = [0, 0, 1.5, 0]),
    (layer) => (layer.patch = [0, 0, 2, -1]),
    (layer) => (layer.patch = [0, 0, 2, 1]),
    (layer) => (layer.id = 'other'),
    (layer) => (layer.dividers = ['invalid']),
    (_, records) => delete records[2].frame.layers[0].dividers,
    (_, records) => (records[3].frame.dividers = [stroke(8).d]),
    (_, records) => (records[4].frame.layers[0].patch = [0, 0, 3, 0]),
  ]) {
    const data = structuredClone(history.snapshot())
    edit(data.records[3].frame.layers[0], data.records)
    assert.throws(() => openProject(data))
  }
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

test('directory entries label undo destinations but cannot become active or enter a backup', () => {
  const drawings = new Drawings(scene('current'))
  drawings.histories.set('next', {
    frame: { docId: 'next', name: 'On disk', width: 320, height: 240 },
    modified: 123,
  })
  drawings.trail.push('next')
  assert.equal(drawings.isLoaded('current'), true)
  assert.equal(drawings.isLoaded('next'), false)
  assert.equal(drawings.stepDestination(1), 'On disk')
  assert.equal(drawings.get('next'), undefined)
  assert.equal(drawings.open('next'), undefined)
  assert.equal(drawings.duplicate('next'), undefined)
  assert.equal(drawings.step(1), undefined)
  assert.equal(drawings.rename('next', 'new'), false)
  drawings.remove('next')
  assert.throws(() => drawings.remove('current'))
  assert.throws(() => drawings.snapshot())
  assert.equal(drawings.id(), 'current')
  assert.deepEqual(drawings.list()[0], {
    id: 'next',
    name: 'On disk',
    width: 320,
    height: 240,
    modified: 123,
  })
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
