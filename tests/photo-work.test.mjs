import test from 'node:test'
import assert from 'node:assert/strict'
import { replayPhotoItems, timeline } from '../src/movie/timeline.js'
import { History } from '../src/storage/history.js'
import { openProject } from '../src/storage/project.js'
import { withoutWorkOnlyPhotos } from '../src/scene/photo-mode.js'

const photo = (id) => ({
  id,
  d: 'M0 0H4V4H0Z',
  raster: 'data:image/png;base64,AAAA',
  rasterWidth: 4,
  rasterHeight: 4,
})
const layer = (id, items) => ({
  id,
  name: id,
  role: 'reference',
  opacity: 1,
  visible: true,
  locked: false,
  blend: 'normal',
  items,
})
const scene = (layers) => ({
  docId: 'drawing',
  name: 'Drawing',
  width: 400,
  height: 300,
  bg: 'none',
  palette: [],
  layers,
})

test('work-only photos stay in projects and undo while leaving clipping bases in place on export', () => {
  const reference = photo('reference')
  const top = { ...layer('ink', [{ id: 'shape', d: 'M0 0H6V6H0Z' }]), clip: true }
  const doc = scene([layer('photo', [reference]), top])
  const history = new History(doc)
  reference.workOnly = true
  assert.equal(history.add(doc), true)

  const reopened = openProject(JSON.parse(JSON.stringify(history.snapshot())))
  assert.deepEqual(reopened.get(), doc)
  const exported = withoutWorkOnlyPhotos(reopened.get())
  assert.equal(exported.layers[0].id, 'photo')
  assert.deepEqual(exported.layers[0].items, [])
  assert.deepEqual(exported.layers[1], top)
  assert.equal(reopened.step(-1).layers[0].items[0].workOnly, undefined)
  assert.equal(reopened.step(1).layers[0].items[0].workOnly, true)
})

test('replay excludes a photo from before it became work-only and after it was removed', () => {
  const reference = photo('reference')
  reference.raster = 'data:image/png;base64,' + 'AAAA'.repeat(64)
  const normal = photo('normal')
  const doc = scene([layer('photos', [reference, normal])])
  const history = new History(doc)
  reference.workOnly = true
  history.add(doc)
  assert.equal(history.records[1].items[0][1].raster, null)
  doc.layers[0].items = [normal]
  history.add(doc)

  const replay = timeline(history)
  for (let time = 0; time <= replay.duration; time += 20) {
    assert.ok(replay.frameAt(time).doc.layers[0].items.every((item) => item.id === 'normal'))
  }
  assert.deepEqual(replayPhotoItems(history), [normal])
  history.seek(0)
  assert.deepEqual(timeline(history).final, history.get())
  assert.deepEqual(
    replayPhotoItems(history),
    [reference, normal].map(({ workOnly, ...item }) => item),
  )
})
