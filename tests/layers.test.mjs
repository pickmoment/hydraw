import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clippingBaseBelow, visiblePaintLayers } from '../src/scene/hierarchy.js'
import { exportSVG } from '../src/io/svg.js'
import paper from 'paper'
import {
  duplicateLayers,
  moveLayer,
  shiftLayers,
  mergeWarning,
  mergeDown,
  clippingBases,
  detachBrokenClips,
  deleteLayers,
} from '../src/ui/panels/layer-operations.js'

const stack = () =>
  ['a', 'b', 'c', 'd'].map((id) => ({
    id,
    name: id,
    visible: true,
    opacity: 1,
    blend: 'normal',
    items: [{ id: id + '-shape' }],
  }))

test('siblings keep one base through reordering, partial duplication and deletion', () => {
  const [a, b, c, d] = stack()
  b.clip = c.clip = true
  const layers = [a, b, c, d]
  const bases = clippingBases(layers)
  assert.equal(bases.get(b), a)
  assert.equal(bases.get(c), a)
  assert.equal(clippingBaseBelow(layers, 2), a)
  assert.equal(detachBrokenClips([a, c, b, d], bases), 0)
  assert.equal(detachBrokenClips([a, c, d], bases), 0)
  const doc = { layers }
  const [copy] = duplicateLayers(doc, new Set(['b']))
  assert.equal(clippingBases(doc.layers).get(copy), a)
  assert.equal(detachBrokenClips([b, c, d], bases), 2)
  assert.ok(!b.clip && !c.clip)
})

test('hidden and empty siblings leave the mask intact and hidden bases never fall through', () => {
  const [a, b, c, d] = stack()
  const layers = [a, b, c, d]
  c.clip = d.clip = true
  c.visible = false
  assert.deepEqual(visiblePaintLayers(layers), [a, b, d])
  c.visible = true
  c.items = []
  assert.deepEqual(visiblePaintLayers(layers), [a, b, d])
  b.opacity = 0
  assert.deepEqual(visiblePaintLayers(layers), [a])
  b.opacity = 1
  b.visible = false
  assert.deepEqual(visiblePaintLayers(layers), [a])
})

test('SVG reuses one mask for all siblings and starts a new one for another base', () => {
  const layers = [...stack(), ...stack().slice(0, 1)]
  for (const [i, l] of layers.entries()) {
    l.items = [{ id: 's' + i, d: 'M0 0H100V100H0Z', fill: '#123456' }]
    l.clip = [1, 2, 4].includes(i)
  }
  const svg = exportSVG({ layers, width: 100, height: 100, bg: '#ffffff' })
  assert.equal(svg.match(/<mask id="clip/g).length, 2)
  assert.equal(svg.match(/mask="url\(#clip0\)"/g).length, 2)
  assert.match(svg, /<use href="#layer3"/)
})

test('merged vector clipping respects transformed shapes, overlaps and cut holes', () => {
  const [base, upper] = stack()
  base.items = [
    { d: 'M0 0H100V100H0Z', fill: '#abc', m: [1, 0, 0, 1, 10, 0], cuts: ['M20 20H40V40H20Z'] },
    { d: 'M90 0H140V100H90Z', fill: '#def' },
  ]
  upper.clip = true
  upper.items = [{ id: 'editable', d: 'M0 0H100V100H0Z', fill: '#111', m: [2, 0, 0, 1, 0, 0] }]
  const state = { doc: { layers: [base, upper] }, currentLayer: upper }
  mergeDown(state)
  assert.equal(state.doc.layers.length, 1)
  const item = base.items.at(-1)
  assert.equal(item.id, 'editable')
  assert.equal(item.cuts, undefined)
  const shape = new paper.CompoundPath({ pathData: item.d, fillRule: item.rule, insert: false })
  assert.deepEqual(
    [2, 10, 20, 50, 60, 90].map((x) => shape.contains([x, 30])),
    [false, true, false, true, true, false],
  )
})

test('intersection removes exterior shapes, keeps interior objects and pins gradients', () => {
  const [base, upper] = stack()
  base.items = [{ d: 'M0 0H100V100H0Z', fill: '#fff' }]
  const inside = { id: 'inside', d: 'M1 1H5V5H1Z', fill: '#fff' }
  upper.items = [
    inside,
    { id: 'outside', d: 'M110 0H200V100H110Z', fill: '#111' },
    {
      id: 'gradient',
      d: 'M50 0H150V100H50Z',
      fill: '#112233',
      gradient: { type: 'linear', angle: 0, end: '#ffffff' },
    },
  ]
  upper.clip = true
  const state = { doc: { layers: [base, upper] }, currentLayer: upper }
  mergeDown(state)
  assert.equal(base.items.length, 3)
  assert.equal(base.items[1], inside)
  assert.equal(base.items[2].gradient.x1, 50)
  assert.equal(base.items[2].gradient.x2, 150)
})

test('a failed intersection or unsupported alpha keeps both layers untouched', () => {
  const [base, upper] = stack()
  upper.clip = true
  base.items = [{ d: 'M0 0H100V100H0Z', fill: '#fff', opacity: 0.5 }]
  upper.items = [{ ...base.items[0], m: [0, 0, 0, 0, 0, 0] }]
  const state = { doc: { layers: [base, upper] }, currentLayer: upper }
  assert.ok(mergeWarning(state.doc.layers, 1))
  base.items[0].opacity = 1
  const before = structuredClone(state.doc)
  assert.ok(mergeDown(state))
  assert.deepEqual(state.doc, before)
})

test('checked layers move as a block by drag, or step over their neighbors with arrows', () => {
  const layers = stack()
  const checked = new Set(['a', 'c'])
  const names = (list) => list.map((l) => l.id).join('')
  assert.equal(names(shiftLayers(layers, checked, 1)), 'badc')
  assert.equal(names(shiftLayers(layers, checked, -1)), 'acbd')
  assert.equal(names(layers), 'abcd')
  assert.ok(moveLayer(layers, 'c', 'd', true, checked))
  assert.equal(names(layers), 'bdac')
  assert.equal(shiftLayers(layers, checked, 1), null)
})

test('deleting a base only releases disconnected clips and respects the lock and last layer', () => {
  const layers = stack()
  layers[1].clip = layers[3].clip = true
  const state = { doc: { layers }, currentLayer: layers[0] }
  const bases = clippingBases(layers)
  layers[0].locked = true
  deleteLayers(state, new Set(['a', 'b']))
  assert.equal(state.doc.layers.length, 4)
  layers[0].locked = false
  deleteLayers(state, new Set(['a', 'b', 'c', 'd']))
  assert.equal(state.doc.layers.length, 4)
  deleteLayers(state, new Set(['a']))
  assert.equal(state.pin, 'b')
  assert.equal(detachBrokenClips(state.doc.layers, bases), 1)
  assert.equal(layers[1].clip, undefined)
  assert.equal(layers[3].clip, true)
})

test('merge keeps painter order and protects layer effects and both locks', () => {
  const layers = stack()
  const state = { doc: { layers }, currentLayer: layers[1] }
  for (const [index, values] of [
    [0, { locked: true }],
    [1, { opacity: 0.8 }],
    [0, { blend: 'multiply' }],
    [2, { clip: true }],
    [1, { visible: false }],
  ]) {
    const before = { ...layers[index] }
    Object.assign(layers[index], values)
    assert.ok(mergeWarning(layers, 1))
    mergeDown(state)
    assert.equal(layers.length, 4)
    layers[index] = before
    state.currentLayer = layers[1]
  }
  mergeDown(state)
  assert.equal(state.pin, 'a')
  assert.deepEqual(
    layers[0].items.map((i) => i.id),
    ['a-shape', 'b-shape'],
  )
})

test('duplicated layers preserve internal groups and detach incomplete groups', () => {
  const lower = {
    id: 'lower',
    role: 'ink',
    name: '선화',
    items: [
      { id: 'first', groups: ['inner', 'cross'] },
      { id: 'second', groups: ['inner', 'cross'] },
    ],
  }
  const upper = {
    id: 'upper',
    role: 'fill',
    name: '면 채색',
    items: [{ id: 'third', groups: ['cross'] }],
  }
  const doc = { layers: [lower, upper] }
  const [one] = duplicateLayers(doc, new Set(['lower']))
  assert.notEqual(one.id, lower.id)
  assert.equal(one.role, 'custom')
  assert.equal(one.name, '선화 복사본')
  assert.deepEqual(doc.layers, [lower, one, upper])
  assert.deepEqual(lower.items[0].groups, ['inner', 'cross'])
  assert.equal(one.items[0].groups.length, 1)
  assert.deepEqual(one.items[0].groups, one.items[1].groups)
  assert.notEqual(one.items[0].groups[0], 'inner')

  const [a, b] = duplicateLayers(doc, new Set(['lower', 'upper']))
  assert.equal(new Set(doc.layers.flatMap((layer) => layer.items.map(({ id }) => id))).size, 8)
  assert.equal(a.items[0].groups.length, 2)
  assert.notEqual(a.items[0].groups[1], 'cross')
  assert.deepEqual(b.items[0].groups, [a.items[0].groups[1]])
})

test('layer reorder treats the list top as the front of the artwork', () => {
  const layers = ['a', 'b', 'c'].map((id) => ({ id }))
  const ids = () => layers.map(({ id }) => id)
  assert.equal(moveLayer(layers, 'a', 'b', false), false)
  assert.equal(moveLayer(layers, 'a', 'c', true), true)
  assert.deepEqual(ids(), ['b', 'c', 'a'])
  assert.equal(moveLayer(layers, 'a', 'b', false), true)
  assert.deepEqual(ids(), ['a', 'b', 'c'])
  assert.equal(moveLayer(layers, 'missing', 'c', false), false)
})
