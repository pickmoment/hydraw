import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { createState } from '../src/editor/state.js'
import { pruneGroups, sceneHierarchy } from '../src/scene/hierarchy.js'
import {
  selectable,
  selectHit,
  selectBox,
  selectDividers,
  transferSelection,
  editSelection,
  selectedItems,
  objectSelection,
  orderDirections,
  oneGroup,
} from '../src/scene/selection.js'

function scene() {
  const layers = ['front', 'back'].map((id) => ({
    id,
    visible: true,
    opacity: 1,
    locked: false,
    items: [{ id: id + '-circle' }, { id: id + '-line' }],
  }))
  return { doc: { layers }, ids: new Set() }
}

function useDOMMatrix(t) {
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

test('selection details count complete groups once and refresh after layer or membership changes', () => {
  const s = scene()
  const [layer, other] = s.doc.layers
  const [a, b] = layer.items
  s.pin = layer.id
  s.ids = new Set([b.id, a.id])
  assert.deepEqual(objectSelection(s), { items: [a, b], count: 2 })
  a.groups = b.groups = ['pair']
  assert.deepEqual(objectSelection(s), { items: [a, b], count: 1 })
  s.ids.delete(b.id)
  assert.deepEqual(objectSelection(s), { items: [], count: 0 })
  s.ids.add(b.id)
  s.pin = other.id
  assert.deepEqual(objectSelection(s), { items: [], count: 0 })
})

test('ungrouped selection respects paint order, stale IDs, visibility and locks on each read', () => {
  const s = scene()
  const [layer, other] = s.doc.layers
  const [a, b] = layer.items
  layer.items.push({ id: 'c', groups: ['pair'] }, { id: 'd', groups: ['pair'] })
  s.pin = layer.id
  s.ids = new Set([b.id, a.id])
  assert.deepEqual(selectedItems(s), [a, b])
  layer.items.reverse()
  assert.deepEqual(objectSelection(s), { items: [b, a], count: 2 })
  s.ids.add(other.items[0].id)
  assert.deepEqual(selectedItems(s), [])
  s.ids.delete(other.items[0].id)
  layer.locked = true
  assert.deepEqual(selectedItems(s), [])
  layer.locked = false
  layer.opacity = 0
  assert.deepEqual(selectedItems(s), [])
  layer.opacity = 1
  s.ids.add('c')
  assert.deepEqual(objectSelection(s), { items: [b, a], count: 2 })
  s.ids.add('d')
  assert.equal(objectSelection(s).count, 3)
})

test('moving selected guides keeps unselected guides and rebinds editing to the new layer', () => {
  const s = createState(scene().doc)
  const [source, target] = s.doc.layers
  s.pin = source.id
  source.dividers = ['M0 0L1 1', 'M2 2L3 3', 'M4 4L5 5']
  target.dividers = ['M6 6L7 7']
  selectDividers(s, [0, 2])
  target.locked = true
  assert.equal(transferSelection(s, target.id, false), false)
  target.locked = false
  assert.ok(transferSelection(s, target.id, false))
  assert.equal(s.pin, target.id)
  assert.deepEqual(source.dividers, ['M2 2L3 3'])
  assert.deepEqual(target.dividers, ['M6 6L7 7', 'M0 0L1 1', 'M4 4L5 5'])
  s.dividerSelection[0].d = 'M9 9L8 8'
  assert.equal(target.dividers[1], 'M9 9L8 8')
  assert.deepEqual(source.dividers, ['M2 2L3 3'])
})

test('order moves multiple runs stably and ignores attempts beyond the layer ends', () => {
  const s = scene()
  const layer = s.doc.layers[0]
  const original = Array.from('abcdefg', (id) => ({ id }))
  layer.items = [...original]
  s.ids = new Set(['f', 'b', 'a', 'd'])
  const order = () => layer.items.map((i) => i.id).join('')
  const directions = () => orderDirections(s.doc, selectedItems(s))
  assert.deepEqual(directions(), { forward: true, backward: true })
  assert.ok(editSelection(s, 'order', 'forward'))
  assert.equal(order(), 'cabedgf')
  assert.ok(editSelection(s, 'order', 'backward'))
  assert.equal(order(), 'abcdefg')
  assert.ok(editSelection(s, 'order', 'front'))
  assert.equal(order(), 'cegabdf')
  assert.deepEqual(directions(), { forward: false, backward: true })
  assert.equal(editSelection(s, 'order', 'forward'), false)
  assert.equal(editSelection(s, 'order', 'front'), false)
  assert.ok(editSelection(s, 'order', 'back'))
  assert.equal(order(), 'abdfceg')
  assert.deepEqual(directions(), { forward: true, backward: false })
  assert.equal(editSelection(s, 'order', 'backward'), false)
  assert.equal(editSelection(s, 'order', 'back'), false)
  assert.deepEqual(selectedItems(s), [original[0], original[1], original[3], original[5]])
})

test('order crosses a neighboring group as a unit and keeps cross-layer members in their layers', () => {
  const s = scene()
  const [a, b, c, d] = selectable(s)
  const [first, second] = s.doc.layers
  const extra = { id: 'extra', groups: ['neighbors'] }
  b.groups = ['neighbors']
  first.items.push(extra)
  a.groups = c.groups = ['pair']
  selectHit(s, a, false)
  assert.ok(editSelection(s, 'order', 'forward'))
  assert.deepEqual(first.items, [b, extra, a])
  assert.deepEqual(second.items, [d, c])
  assert.deepEqual(selectedItems(s), [a, c])
  assert.ok(editSelection(s, 'order', 'backward'))
  assert.deepEqual(first.items, [a, b, extra])
  assert.deepEqual(second.items, [c, d])
  second.locked = true
  assert.equal(editSelection(s, 'order', 'front'), false)
  second.locked = false
  s.pin = first.id
  assert.equal(editSelection(s, 'order', 'front'), false)
  assert.deepEqual(first.items, [a, b, extra])
  assert.deepEqual(second.items, [c, d])
})

test('groups preserve layer order and ungroup one level at a time', () => {
  const s = scene()
  const [a, b, c, d] = selectable(s)
  selectHit(s, a, false)
  selectHit(s, c, true)
  editSelection(s, 'group')
  selectHit(s, b, true)
  editSelection(s, 'group')
  s.ids.clear()
  selectHit(s, c, false)
  assert.deepEqual(selectedItems(s), [a, b, c])
  assert.ok(oneGroup(selectedItems(s)))
  editSelection(s, 'ungroup')
  selectHit(s, a, false)
  assert.deepEqual(selectedItems(s), [a, c])
  assert.deepEqual(
    s.doc.layers.map((l) => l.items),
    [
      [a, b],
      [c, d],
    ],
  )
  editSelection(s, 'ungroup')
  selectHit(s, a, false)
  assert.deepEqual(selectedItems(s), [a])
})

test('selection never includes part of a locked or hidden group', () => {
  const s = scene()
  const [a, b, c, d] = selectable(s)
  a.groups = c.groups = ['both']
  s.doc.layers[1].locked = true
  assert.equal(selectHit(s, a, false), false)
  assert.deepEqual(selectable(s), [b])
  s.doc.layers[1].locked = false
  s.doc.layers[1].visible = false
  assert.deepEqual(selectable(s), [b])
  s.doc.layers[1].visible = true
  s.doc.layers[1].opacity = 0
  assert.deepEqual(selectable(s), [b])
  s.doc.layers[1].opacity = 1
  s.pin = 'front'
  assert.deepEqual(selectable(s), [a, b])
  assert.equal(selectHit(s, a, false), true)
  assert.deepEqual(selectedItems(s), [a])
  assert.equal(selectHit(s, d, false), false)
  s.pin = null
  assert.deepEqual(selectable(s), [a, b, c, d])
})

test('the logical tree keeps shared layer references and prunes single-child groups', () => {
  const s = scene()
  const [a, b, c, d] = selectable(s)
  a.groups = c.groups = ['inner', 'outer']
  d.groups = ['outer']
  const hierarchy = sceneHierarchy(s.doc)
  const [na, nb, nc, nd] = hierarchy.objects
  const outer = na.root
  const inner = na.parent
  assert.deepEqual(
    hierarchy.objects.map((node) => node.item),
    [a, b, c, d],
  )
  assert.deepEqual(hierarchy.layers[0].objects, [na, nb])
  assert.deepEqual(hierarchy.layers[1].objects, [nc, nd])
  assert.equal(outer.parent, hierarchy)
  assert.equal(inner.parent, outer)
  assert.deepEqual(outer.children, [inner, nd])
  assert.deepEqual(inner.children, [na, nc])
  assert.equal(nb.parent, hierarchy.layers[0])

  s.doc.layers[1].items.pop()
  assert.equal(sceneHierarchy(s.doc).byId.get(a.id).root.id, 'inner')
  assert.deepEqual(a.groups, ['inner', 'outer'])
  pruneGroups(s.doc)
  assert.deepEqual(a.groups, ['inner'])
  assert.deepEqual(c.groups, ['inner'])

  s.doc.layers.pop()
  assert.equal(sceneHierarchy(s.doc).byId.get(a.id).root.type, 'object')
  pruneGroups(s.doc)
  assert.equal(a.groups, undefined)
})

test('malformed links collapse without joining branches or losing valid siblings', () => {
  const s = scene()
  const [a, b, c, d] = selectable(s)
  a.groups = ['inner', 'shared', 'inner', 'invalid value']
  b.groups = ['shared', 'inner']
  c.groups = ['shared', 'other']
  d.groups = ['other', null]

  selectHit(s, a, false)
  assert.deepEqual(selectedItems(s), [a, b])
  assert.ok(oneGroup(selectedItems(s), s))
  selectHit(s, c, true)
  assert.deepEqual(selectedItems(s), [a, b, c, d])
  assert.equal(oneGroup(selectedItems(s), s), false)
  pruneGroups(s.doc)
  assert.deepEqual(a.groups, ['inner'])
  assert.deepEqual(b.groups, ['inner'])
  assert.deepEqual(c.groups, ['other'])
  assert.deepEqual(d.groups, ['other'])
})

test('deleting a malformed branch does not restore an ambiguous group ID', () => {
  const s = scene()
  const [a, b, c, d] = selectable(s)
  a.groups = b.groups = ['shared']
  c.groups = ['shared', 'other']
  d.groups = ['other']
  selectHit(s, c, false)
  assert.deepEqual(selectedItems(s), [c, d])
  assert.equal(editSelection(s, 'delete'), true)
  selectHit(s, a, false)
  assert.deepEqual(selectedItems(s), [a])
  assert.equal(a.groups, undefined)
  assert.equal(b.groups, undefined)
})

test('marquee selection requires all nested members and revalidates stale selections', (t) => {
  useDOMMatrix(t)
  const s = scene()
  const [a, b, c, d] = selectable(s)
  a.groups = c.groups = ['inner', 'outer']
  d.groups = ['outer']
  for (const [index, item] of [a, b, c, d].entries()) {
    item.text = { width: 5, height: 5 }
    item.m = [1, 0, 0, 1, 10 * index, 0]
  }
  selectBox(s, { x: 9, y: 0 }, { x: 25, y: 5 }, new Set([a.id]))
  assert.deepEqual(selectedItems(s), [b])
  selectBox(s, { x: 0, y: 0 }, { x: 35, y: 5 }, s.ids)
  assert.deepEqual(selectedItems(s), [a, b, c, d])
  s.doc.layers[1].locked = true
  assert.deepEqual(selectedItems(s), [b])
  assert.equal(editSelection(s, 'delete'), true)
  assert.deepEqual(
    s.doc.layers.map((layer) => layer.items),
    [[a], [c, d]],
  )
})

test('duplicating a cross-layer group preserves painter order and remaps all nesting', (t) => {
  useDOMMatrix(t)
  const s = scene()
  const [a, b, c, d] = selectable(s)
  a.groups = c.groups = ['inner', 'outer']
  d.groups = ['outer']
  a.m = [1, 0, 0, 1, 4, 2]
  selectHit(s, a, false)
  assert.equal(editSelection(s, 'duplicate'), true)
  const [ac, cc, dc] = selectedItems(s)
  assert.deepEqual(
    s.doc.layers.map((layer) => layer.items),
    [
      [a, b, ac],
      [c, d, cc, dc],
    ],
  )
  assert.deepEqual(ac.groups, cc.groups)
  assert.deepEqual(dc.groups, ac.groups.slice(1))
  assert.notEqual(ac.groups[0], 'inner')
  assert.notEqual(dc.groups[0], 'outer')
  assert.deepEqual(ac.m, [1, 0, 0, 1, 32, 30])
  assert.equal(editSelection(s, 'delete'), true)
  assert.deepEqual(
    s.doc.layers.map((layer) => layer.items),
    [
      [a, b],
      [c, d],
    ],
  )
})
