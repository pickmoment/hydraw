import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { brushable, brushMask, lookFaces, lookPreview } from '../src/scene/art-looks.js'
import { evaluate } from '../src/scene/object.js'
import { History } from '../src/storage/history.js'

const d = 'M0 0H100V100H0Z'
const fill = '#fe7f53'
const face = { id: 'a', d, fill }
const style = { look: 'wash', lookStrength: 0.86 }
const layer = (id, ...items) => ({ id, visible: true, opacity: 1, items })

test('face previews preserve paint and page settings, excluding locked, hidden and transparent targets', () => {
  const gradient = { type: 'linear', angle: 34, end: '#ff0000' }
  const patch = { fill, d, gradient, medium: 'watercolor', strength: 0.45, underpaint: [{ fill }] }
  const item = { ...face, patches: [patch] }
  const other = { id: 'b', fill: fill.toUpperCase(), d }
  const doc = {
    docId: 'drawing',
    look: 'flat',
    layers: [
      layer('base', item, { ...face, id: 'dim', opacity: 0.6 }),
      layer('other', other),
      { ...layer('locked', { ...face, id: 'locked' }), locked: true },
      { ...layer('hidden', { ...face, id: 'hidden' }), visible: false },
      { ...layer('zero', { ...face, id: 'zero' }), opacity: 0 },
      layer('raster', { ...face, id: 'raster', raster: 'photo' }),
    ],
  }
  const initial = structuredClone(doc)
  const faces = lookFaces(doc)
  assert.equal(faces.size, 4)
  assert.deepEqual(faces.get(item).group, [item, other])
  assert.deepEqual(lookFaces(doc, 'other').get(other).group, [other])
  const next = lookPreview(doc, style, 'face', new Set([patch]))
  assert.deepEqual(doc, initial)
  assert.equal(next.look, 'flat')
  assert.equal(next.layers[1], doc.layers[1])
  const changed = next.layers[0].items[0]
  assert.equal(changed.look, undefined)
  assert.deepEqual(changed.patches, [{ ...patch, ...style }])
  assert.equal(lookPreview(next, style, 'face', new Set(changed.patches)), next)
  const whole = lookPreview(next, { look: 'plain' }, 'all')
  assert.equal(whole.look, undefined)
  assert.equal(whole.layers, next.layers)
  const history = new History(doc)
  history.add(lookPreview(doc, style, 'color', new Set(faces.get(item).group)))
  assert.equal(history.records[1].items.length, 2)
  assert.deepEqual(history.step(-1), initial)
})

test('partial looks require flat opaque paint, retain prior marks and union overlapping brush paths in item space', () => {
  paper.setup([400, 400])
  for (const options of [
    { texture: 0.4 },
    { fill: '#fe7f5355' },
    { gradient: {} },
    { opacity: 0.9 },
    { coatOpacity: 0.5 },
    { medium: 'ink' },
    { patches: [{ d, fill: '#111' }] },
    { fade: 2 },
  ])
    assert.equal(brushable({ ...face, ...options }), false)
  const item = { ...face, m: [0, 2, -3, 0, 330, 20], patches: [{ fill, d, ...style }] }
  assert.ok(brushable(item))
  const a = { x: 180, y: 60 },
    b = { x: 180, y: 200 }
  const first = brushMask(item, [a, b, a], 30)
  const second = brushMask(
    item,
    [
      { x: 90, y: 130 },
      { x: 270, y: 130 },
    ],
    30,
    first,
  )
  const path = new paper.CompoundPath({ pathData: second, fillRule: 'evenodd', insert: false })
  assert.ok(path.contains([55, 50]))
  assert.ok(path.contains([55, 28]))
  assert.ok(path.contains([32, 50]))
  assert.ok(!path.contains([32, 58]))
  const doc = { layers: [layer('base', item)] }
  const draft = lookPreview(doc, style, 'brush', null, new Map([[item, second]]))
  const changed = draft.layers[0].items[0]
  assert.deepEqual(changed.patches, [...item.patches, { d: second, fill, ...style }])
  assert.equal(evaluate(changed).paints.at(-1).clip.d, d)
  assert.equal(item.patches.length, 1)
})
