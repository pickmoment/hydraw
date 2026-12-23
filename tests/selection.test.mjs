import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { pruneGroups, sceneHierarchy } from '../src/scene/hierarchy.js'
import {
  selectable,
  selectHit,
  selectBox,
  editSelection,
  selectedItems,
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

test('selection never includes eraser masks or part of a locked or hidden group', () => {
  const s = scene()
  const [a, b, c, d] = selectable(s)
  a.groups = c.groups = ['both']
  d.erase = true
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
  assert.deepEqual(selectable(s), [b])
  assert.equal(selectHit(s, d, false), false)
  s.pin = null
  assert.deepEqual(selectable(s), [a, b, c])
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
