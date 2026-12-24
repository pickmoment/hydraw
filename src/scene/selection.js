import { bounds } from './hit-test.js'
import { id, matrix, values } from './model.js'
import { refresh } from './source.js'
import { nodeEdit, shiftNodes, deleteNodes, isNodeMode } from './node-edit.js'
import {
  groupAncestors,
  groupPath,
  layerEditable,
  membersOf,
  pruneGroups,
  sceneHierarchy,
  writeGroups,
} from './hierarchy.js'

const hierarchyOf = (s) => sceneHierarchy(s.doc, { pin: s.pin })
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
  const roots = new Set(
    hierarchy.roots.filter(
      (node) => node.editable && membersOf(node).every(({ item }) => ids.has(item.id)),
    ),
  )
  return hierarchy.objects.filter(({ root }) => roots.has(root))
}

export const selectedItems = (s) =>
  s.ids.size ? selectedNodes(hierarchyOf(s), s.ids).map(({ item }) => item) : []

const rootsOf = (nodes) => [...new Set(nodes.map((node) => node.root))]
export const selectionCount = (s) => rootsOf(selectedNodes(hierarchyOf(s), s.ids)).length

export const selectable = (s) =>
  hierarchyOf(s)
    .objects.filter(({ root }) => root.editable)
    .map(({ item }) => item)

export function selectHit(s, item, add) {
  const root = hierarchyOf(s).byId.get(item.id)?.root
  if (!root?.editable) return false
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

export function selectBox(s, a, b, base) {
  const left = Math.min(a.x, b.x),
    top = Math.min(a.y, b.y)
  const right = Math.max(a.x, b.x),
    bottom = Math.max(a.y, b.y)
  const hierarchy = hierarchyOf(s)
  const inside = new Set()
  for (const root of hierarchy.roots) {
    if (!root.editable) continue
    const members = membersOf(root)
    if (
      members.every(({ item }) => base.has(item.id)) ||
      members.every(({ item }) =>
        corners(item).every((p) => p.x >= left && p.x <= right && p.y >= top && p.y <= bottom),
      )
    )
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
  const nodes = selectedNodes(hierarchyOf(s), s.ids)
  if (!nodes.length) return false
  s.clipboard = { items: cloneNodes(nodes), source: s.doc.docId }
  return true
}

export function pasteSelection(s) {
  const clip = s.clipboard
  if (!clip?.items.length) return false
  const { layers, docId, width, height } = s.doc
  const editable = layers.filter((layer) => layerEditable(layer, s.pin))
  const destination = editable.find((layer) => layer.role === 'ink') ?? editable.at(-1)
  if (!destination) return false
  const nodes = sceneHierarchy({ layers: [{ ...destination, items: clip.items }] }).objects
  const copies = cloneNodes(nodes)
  const [start, , end] = frame(copies)
  // Preserve coordinates on the first cross-document paste when they fit.
  const step = clip.step != null && clip.target === docId ? clip.step + 1 : Number(clip.source === docId)
  function offset(axis, length) {
    const delta = step * 28
    if (start[axis] + delta >= 0 && end[axis] + delta <= length) return delta
    return (length - start[axis] - end[axis]) / 2
  }
  translate(copies, offset('x', width), offset('y', height))
  for (const copy of copies) destination.items.push(copy)
  clip.target = docId
  clip.step = step
  s.ids = new Set(copies.map((item) => item.id))
  s.mode = 'move'
  s.ball = s.nodeEdit = null
  s.picking = s.hand = false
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

export function editSelection(s, op, arg) {
  if (!s.ids.size) return false
  const hierarchy = hierarchyOf(s)
  const nodes = selectedNodes(hierarchy, s.ids)
  if (!nodes.length) return false
  if (isNodeMode(s.mode) && (op === 'delete' || op === 'nudge')) {
    if (nodes.length !== 1) return false
    const item = nodes[0].item
    if (s.mode === 'cuts' ? !item.cuts?.[s.cutIndex] : item.text || item.raster) return false
    const edit = nodeEdit(s, item)
    if (op === 'delete') return deleteNodes(edit)
    const [x, y] = arg.split(',').map(Number)
    const m = matrix(item).inverse()
    return shiftNodes(edit, m.a * x + m.c * y, m.b * x + m.d * y)
  }
  if (s.mode === 'balls' && nodes.length === 1 && (op === 'delete' || op === 'nudge')) {
    const item = nodes[0].item
    if (!item.balls?.includes(s.ball)) return false
    if (op === 'nudge') {
      const [x, y] = arg.split(',').map(Number)
      const m = matrix(item).inverse()
      s.ball.x += m.a * x + m.c * y
      s.ball.y += m.b * x + m.d * y
      refresh(item)
      return true
    }
    const remaining = item.balls.filter((b) => b !== s.ball)
    s.ball = null
    if (remaining.some((b) => !b.subtract)) {
      item.balls = remaining
      refresh(item)
      return true
    }
    // Removing the last positive stamp also removes its now orphaned cuts.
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
