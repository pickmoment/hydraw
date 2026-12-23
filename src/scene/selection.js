import { bounds } from './hit-test.js'
import { id, matrix, values } from './model.js'
import { refresh } from './source.js'
import { nodeEdit, shiftNodes, deleteNodes, isNodeMode } from './node-edit.js'
import {
  groupAncestors,
  groupPath,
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

export function editSelection(s, op, arg) {
  if (!s.ids.size) return false
  const hierarchy = hierarchyOf(s)
  const nodes = selectedNodes(hierarchy, s.ids)
  if (!nodes.length) return false
  if (isNodeMode(s.mode) && (op === 'delete' || op === 'nudge')) {
    if (nodes.length !== 1) return false
    const item = nodes[0].item
    if (s.mode === 'cuts' ? !item.cuts?.[s.cutIndex] : item.text) return false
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
  if (op === 'group') {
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
    const remap = new Map()
    const move = new DOMMatrix().translate(28, 28)
    const copies = nodes.map((node) => {
      const { item, layer } = node
      const copy = { ...structuredClone(item), id: id(), m: values(move.multiply(matrix(item))) }
      writeGroups(
        copy,
        groupAncestors(node).map((group) => {
          if (!remap.has(group)) remap.set(group, id())
          return remap.get(group)
        }),
      )
      return { layer, copy }
    })
    for (const { layer, copy } of copies) layer.items.push(copy)
    s.ids = new Set(copies.map(({ copy }) => copy.id))
  } else if (op === 'delete') {
    const removed = new Set(nodes.map(({ item }) => item))
    pruneGroups(s.doc, hierarchy)
    for (const layer of new Set(nodes.map((node) => node.layer)))
      layer.items = layer.items.filter((item) => !removed.has(item))
    pruneGroups(s.doc)
    s.ids.clear()
  } else if (op === 'nudge') {
    const [x, y] = arg.split(',').map(Number)
    const move = new DOMMatrix().translate(x, y)
    for (const { item } of nodes) item.m = values(move.multiply(matrix(item)))
  } else return false
  s.mode = 'move'
  return true
}
