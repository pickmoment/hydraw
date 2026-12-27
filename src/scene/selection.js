import { appendGuides, copyParts, removeGuides } from './part-groups.js'
import { bounds } from './hit-test.js'
import { id, matrix, values, transformDivider, insertLayer } from './model.js'
import { nodeEdit, shiftNodes, deleteNodes, isNodeMode, scaleNodes } from './node-edit.js'
import {
  groupAncestors,
  groupPath,
  layerEditable,
  membersOf,
  pruneGroups,
  sceneHierarchy,
  writeGroups,
} from './hierarchy.js'

// Legacy groups may span layers. Select only their members on the active layer.
const hierarchyOf = (s) => {
  const pin = s.pin
  return sceneHierarchy(pin ? { layers: s.doc.layers.filter((l) => l.id === pin) } : s.doc)
}
export const groupOf = (item) => groupPath(item).at(-1)

export function oneGroup(items, s) {
  if (items.length < 2) return false
  if (s) {
    const { byId } = hierarchyOf(s)
    const root = byId.get(items[0].id)?.root
    return root?.type === 'group' && items.every((item) => byId.get(item.id)?.root === root)
  }
  const group = groupOf(items[0])
  return !!group && items.every((item) => groupOf(item) === group)
}

function selectedNodes(hierarchy, ids) {
  if (ids.size && [...ids].some((id) => !hierarchy.byId.has(id))) return []
  const roots = new Set(
    hierarchy.roots.filter(
      (node) => node.editable && membersOf(node).every(({ item }) => ids.has(item.id)),
    ),
  )
  return hierarchy.objects.filter(({ root }) => roots.has(root))
}

export const selectedItems = (s) =>
  s.dividerSelection?.length ? s.dividerSelection : objectSelection(s).items

// Node tools edit paths on the current layer without adding painted objects.
export function selectDividers(s, indices, mode = 'move') {
  s.selected = null
  s.mode = indices.length === 1 ? mode : 'move'
  s.dividerSelection = indices.map((index) => ({
    index,
    get d() {
      return s.currentLayer.dividers[index]
    },
    set d(value) {
      s.currentLayer.dividers = s.currentLayer.dividers.with(index, value)
    },
  }))
}

const rootsOf = (nodes) => [...new Set(nodes.map((node) => node.root))]

// A transform redraw reads this on every move. Ungrouped objects on the active
// layer only need a painter-order scan, even if other objects belong to groups.
export function objectSelection(s) {
  if (!s.ids.size || s.dividerSelection?.length) return { items: [], count: 0 }
  const pin = s.pin
  if (pin) {
    const layer = s.doc.layers.find((layer) => layer.id === pin)
    if (!layer || !layerEditable(layer)) return { items: [], count: 0 }
    const items = layer.items.filter((item) => s.ids.has(item.id))
    if (items.length !== s.ids.size) return { items: [], count: 0 }
    if (!items.some((item) => item.groups?.length)) return { items, count: items.length }
  }
  const nodes = selectedNodes(hierarchyOf(s), s.ids)
  return { items: nodes.map(({ item }) => item), count: rootsOf(nodes).length }
}

export const selectionCount = (s) => objectSelection(s).count

export const selectable = (s) =>
  hierarchyOf(s)
    .objects.filter(({ root }) => root.editable)
    .map(({ item }) => item)

// Selection always contains entire groups, even when expanding by pen type.
export function selectMatchingPens(s, tips) {
  const next = new Set()
  for (const root of hierarchyOf(s).roots) {
    const members = membersOf(root)
    const pens = members.filter(({ item }) => item.spine)
    if (root.editable && pens.length && pens.every(({ item }) => tips.has(item.tip)))
      for (const { item } of members) next.add(item.id)
  }
  s.ids = next
}

export function selectHit(s, item, add) {
  const root = hierarchyOf(s).byId.get(item.id)?.root
  if (!root?.editable) return false
  s.dividerSelection = []
  const members = membersOf(root)
  const remove = add && members.every(({ item }) => s.ids.has(item.id))
  if (!add) s.ids.clear()
  for (const { item } of members) {
    if (remove) s.ids.delete(item.id)
    else s.ids.add(item.id)
  }
  s.mode = 'move'
  return true
}

export function corners(i) {
  const { x, y, w, h } = bounds(i)
  const m = matrix(i)
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ].map(([x, y]) => m.transformPoint({ x, y }))
}

export function frame(items) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (const i of items)
    for (const p of corners(i)) {
      left = Math.min(left, p.x)
      top = Math.min(top, p.y)
      right = Math.max(right, p.x)
      bottom = Math.max(bottom, p.y)
    }
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ]
}

export function selectBox(s, a, b, base, baseDividers = [], guidesOnly = false, polygon = null) {
  const left = Math.min(a.x, b.x),
    top = Math.min(a.y, b.y)
  const right = Math.max(a.x, b.x),
    bottom = Math.max(a.y, b.y)
  function containsPoint(p) {
    if (!polygon) return p.x >= left && p.x <= right && p.y >= top && p.y <= bottom
    let within = false
    let q = polygon.at(-1)
    for (const r of polygon) {
      if (r.y > p.y !== q.y > p.y && p.x < ((q.x - r.x) * (p.y - r.y)) / (q.y - r.y) + r.x)
        within = !within
      q = r
    }
    return within
  }
  const contains = (item) => corners(item).every(containsPoint)
  if (
    !polygon &&
    s.showDividers &&
    !base.size &&
    s.currentLayer.dividers?.length &&
    layerEditable(s.currentLayer)
  ) {
    const indices = new Set(baseDividers.map((item) => item.index))
    s.currentLayer.dividers.forEach((d, index) => {
      if (contains({ d })) indices.add(index)
    })
    if (indices.size || guidesOnly) {
      selectDividers(s, [...indices])
      return
    }
  }
  if (guidesOnly) return
  const hierarchy = hierarchyOf(s)
  const inside = new Set()
  for (const root of hierarchy.roots) {
    if (!root.editable) continue
    const members = membersOf(root)
    if (members.every(({ item }) => base.has(item.id)) || members.every(({ item }) => contains(item)))
      inside.add(root)
  }
  s.ids = new Set(hierarchy.objects.filter(({ root }) => inside.has(root)).map(({ item }) => item.id))
}

// Duplicate and paste both remap every nested group. Store only detached items,
// never layer references, in the clipboard so it survives document switches.
function cloneNodes(nodes) {
  const remap = new Map()
  return nodes.map((node) => {
    const copy = { ...structuredClone(node.item), id: id() }
    writeGroups(
      copy,
      groupAncestors(node).map((group) => {
        if (!remap.has(group)) remap.set(group, id())
        return remap.get(group)
      }),
    )
    return copy
  })
}

function translate(items, dx, dy) {
  if (!dx && !dy) return
  const move = new DOMMatrix().translate(dx, dy)
  for (const item of items) item.m = values(move.multiply(matrix(item)))
}

export function copySelection(s) {
  if (s.tool !== 'transform') return false
  if (s.dividerSelection?.length) {
    if (!layerEditable(s.currentLayer)) return false
    s.clipboard = {
      parts: copyParts(
        s.currentLayer,
        s.dividerSelection.map((item) => item.index),
      ),
      dividers: s.dividerSelection.map((item) => item.d),
      source: s.doc.docId,
    }
    return true
  }
  const nodes = selectedNodes(hierarchyOf(s), s.ids)
  if (!nodes.length) return false
  s.clipboard = { items: cloneNodes(nodes), source: s.doc.docId }
  return true
}

function placeSelection(s, destination, items, dividers, parts) {
  s.pin = destination.id
  s.selected = null
  s.mode = 'move'
  s.picking = s.hand = false
  if (dividers) {
    selectDividers(s, appendGuides(destination, dividers, parts))
  } else {
    destination.items = destination.items.concat(items)
    s.ids = new Set(items.map((item) => item.id))
  }
}

// Move existing objects without changing their identity or the clipboard.
export function transferSelection(s, targetId, copy) {
  const source = s.currentLayer
  if (s.tool !== 'transform' || !layerEditable(source)) return false
  const guides = s.dividerSelection
  const nodes = guides.length ? [] : selectedNodes(hierarchyOf(s), s.ids)
  if (!guides.length && !nodes.length) return false
  const target =
    targetId === '' ? insertLayer(s.doc, source) : s.doc.layers.find((l) => l.id === targetId)
  if (!target || source === target || !layerEditable(target)) return false
  if (guides.length) {
    const paths = guides.map((item) => item.d)
    const parts = copyParts(
      source,
      guides.map((item) => item.index),
    )
    if (!copy) {
      const indices = new Set(guides.map((item) => item.index))
      removeGuides(source, indices)
    }
    placeSelection(s, target, null, paths, parts)
  } else {
    const items = copy ? cloneNodes(nodes) : nodes.map((node) => node.item)
    if (!copy) source.items = source.items.filter((item) => !s.ids.has(item.id))
    placeSelection(s, target, items)
  }
  return true
}

export function pasteSelection(s, inPlace = false) {
  const clip = s.clipboard
  if (!clip?.items?.length && !clip?.dividers?.length) return false
  const { layers, docId, width, height } = s.doc
  const destination = layers.find((layer) => layer.id === s.pin)
  if (!destination || !layerEditable(destination)) return false
  const copies = clip.items
    ? cloneNodes(sceneHierarchy({ layers: [{ ...destination, items: clip.items }] }).objects)
    : null
  const [start, , end] = frame(copies ?? clip.dividers.map((d) => ({ d })))
  // Preserve coordinates on the first cross-document paste when they fit.
  const step = clip.step != null && clip.target === docId ? clip.step + 1 : Number(clip.source === docId)
  function offset(axis, length) {
    if (inPlace) return 0
    const delta = step * 28
    if (start[axis] + delta >= 0 && end[axis] + delta <= length) return delta
    return (length - start[axis] - end[axis]) / 2
  }
  const dx = offset('x', width),
    dy = offset('y', height)
  let paths = clip.dividers
  if (copies) translate(copies, dx, dy)
  else if (dx || dy) {
    const m = new DOMMatrix().translate(dx, dy)
    paths = paths.map((d) => transformDivider(d, m))
  }
  placeSelection(s, destination, copies, paths, clip.parts)
  if (!inPlace) {
    clip.target = docId
    clip.step = step
  }
  return true
}

function arrange(nodes, op, arg) {
  const roots = rootsOf(nodes)
  const distribute = op === 'distribute'
  if (roots.length < (distribute ? 3 : 2)) return false
  const options = distribute ? ['x', 'y'] : ['left', 'center', 'right', 'top', 'middle', 'bottom']
  if (!options.includes(arg)) return false
  const axis = distribute ? arg : options.indexOf(arg) < 3 ? 'x' : 'y'
  const boxes = roots.map((root) => {
    const items = membersOf(root).map((node) => node.item)
    const [a, , b] = frame(items)
    return { items, start: a[axis], end: b[axis] }
  })
  const move = (items, delta) => translate(items, axis === 'x' ? delta : 0, axis === 'y' ? delta : 0)
  if (distribute) {
    boxes.sort((a, b) => a.start - b.start || a.end - b.end)
    const total = boxes.reduce((sum, b) => sum + b.end - b.start, 0)
    const gap = (boxes.at(-1).end - boxes[0].start - total) / (boxes.length - 1)
    let next = boxes[0].end + gap
    for (const { items, start, end } of boxes.slice(1, -1)) {
      move(items, next - start)
      next += end - start + gap
    }
  } else {
    const min = Math.min(...boxes.map((b) => b.start))
    const max = Math.max(...boxes.map((b) => b.end))
    const fraction = (options.indexOf(arg) % 3) / 2
    for (const { items, start, end } of boxes)
      move(items, (min - start) * (1 - fraction) + (max - end) * fraction)
  }
  return true
}

// Items are painted from back to front. Only a boundary between selected
// and unselected items in the same layer permits a change in that direction.
export function orderDirections(doc, items) {
  const selected = new Set(items)
  let forward = false,
    backward = false
  for (const layer of doc.layers) {
    let previous
    for (const item of layer.items) {
      const current = selected.has(item)
      if (previous === true && !current) forward = true
      if (previous === false && current) backward = true
      if (forward && backward) return { forward, backward }
      previous = current
    }
  }
  return { forward, backward }
}

function reorder(hierarchy, nodes, direction) {
  if (!['front', 'forward', 'backward', 'back'].includes(direction)) return false
  const selected = new Set(nodes)
  const forward = direction === 'front' || direction === 'forward'
  const toEdge = direction === 'front' || direction === 'back'
  let changed = false
  for (const { layer, objects } of hierarchy.layers) {
    if (!objects.some((n) => selected.has(n))) continue
    // Treat adjacent members of the same group as one step. Never regroup
    // interleaved objects or move members across a layer boundary.
    const runs = []
    for (const node of objects) {
      if (runs.at(-1)?.root !== node.root)
        runs.push({ root: node.root, moving: selected.has(node), items: [] })
      runs.at(-1).items.push(node.item)
    }
    if (toEdge) {
      const moving = runs.filter((r) => r.moving)
      const rest = runs.filter((r) => !r.moving)
      if (!rest.length) continue
      const ordered = forward ? rest.concat(moving) : moving.concat(rest)
      if (ordered.every((run, i) => run === runs[i])) continue
      layer.items = ordered.flatMap((r) => r.items)
    } else {
      // Walk from the destination edge so a consecutive selection moves
      // together and no member advances twice.
      const step = forward ? 1 : -1
      let moved = false
      for (let i = forward ? runs.length - 2 : 1; i >= 0 && i < runs.length; i -= step) {
        if (!runs[i].moving || runs[i + step].moving) continue
        ;[runs[i], runs[i + step]] = [runs[i + step], runs[i]]
        moved = true
      }
      if (!moved) continue
      layer.items = runs.flatMap((r) => r.items)
    }
    changed = true
  }
  return changed
}

function editNodes(s, item, op, arg) {
  const edit = nodeEdit(s, item)
  if (op === 'delete') return deleteNodes(edit)
  if (op === 'scaleNodes') {
    if (s.picking || (arg !== 'grow' && arg !== 'shrink')) return false
    // Inverse steps let the user go back and forth without drifting.
    const ratio = 1 + s.nodeScaleStep / 100
    return scaleNodes(edit, arg === 'grow' ? ratio : 1 / ratio)
  }
  const [x, y] = arg.split(',').map(Number)
  const m = matrix(item).inverse()
  return shiftNodes(edit, m.a * x + m.c * y, m.b * x + m.d * y)
}

export function editSelection(s, op, arg) {
  const editPath = isNodeMode(s.mode) && ['delete', 'nudge', 'scaleNodes'].includes(op)
  if (s.dividerSelection?.length) {
    const layer = s.currentLayer
    if (!layerEditable(layer)) return false
    const indices = new Set(s.dividerSelection.map((item) => item.index))
    if (op === 'removeDivider' || (op === 'delete' && !s.nodeEdit?.selected.size)) {
      removeGuides(layer, indices)
      s.selected = null
      s.mode = 'move'
      return true
    }
    if (op === 'nudge' && !s.nodeEdit?.selected.size) {
      const [x, y] = arg.split(',').map(Number)
      const move = new DOMMatrix().translate(x, y)
      layer.dividers = layer.dividers.map((d, index) =>
        indices.has(index) ? transformDivider(d, move) : d,
      )
      return true
    }
    if (op === 'duplicate') {
      const parts = copyParts(layer, [...indices])
      const offset = new DOMMatrix().translate(28, 28)
      const copies = s.dividerSelection.map((item) => transformDivider(item.d, offset))
      selectDividers(s, appendGuides(layer, copies, parts), s.mode)
      return true
    }
    return editPath && !!s.selectedDivider && editNodes(s, s.selectedDivider, op, arg)
  }
  if (!s.ids.size) return false
  const hierarchy = hierarchyOf(s)
  const nodes = selectedNodes(hierarchy, s.ids)
  if (!nodes.length) return false
  if (op === 'order') return reorder(hierarchy, nodes, arg)
  if (editPath) {
    if (nodes.length !== 1) return false
    const item = nodes[0].item
    if (s.mode === 'cuts' ? !item.cuts?.[s.cutIndex] : item.text || item.raster) return false
    return editNodes(s, item, op, arg)
  }
  if (op === 'align' || op === 'distribute') {
    if (!arrange(nodes, op, arg)) return false
  } else if (op === 'group') {
    if (nodes.every(({ root }) => root === nodes[0].root)) return false
    const group = id()
    pruneGroups(s.doc, hierarchy)
    for (const node of nodes)
      writeGroups(node.item, [...groupAncestors(node).map((parent) => parent.id), group])
  } else if (op === 'ungroup') {
    if (!nodes.some(({ root }) => root.type === 'group')) return false
    pruneGroups(s.doc, hierarchy)
    for (const node of nodes)
      writeGroups(
        node.item,
        groupAncestors(node)
          .slice(0, -1)
          .map((group) => group.id),
      )
  } else if (op === 'duplicate') {
    const copies = cloneNodes(nodes)
    translate(copies, 28, 28)
    copies.forEach((copy, index) => nodes[index].layer.items.push(copy))
    s.ids = new Set(copies.map((copy) => copy.id))
  } else if (op === 'delete') {
    const removed = new Set(nodes.map(({ item }) => item))
    pruneGroups(s.doc, hierarchy)
    for (const layer of new Set(nodes.map((node) => node.layer)))
      layer.items = layer.items.filter((item) => !removed.has(item))
    pruneGroups(s.doc)
    s.ids.clear()
  } else if (op === 'nudge') {
    const [x, y] = arg.split(',').map(Number)
    translate(
      nodes.map((node) => node.item),
      x,
      y,
    )
  } else return false
  s.mode = 'move'
  return true
}
