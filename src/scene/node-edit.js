import { editablePath, nodesPath, splitSegment } from '../geometry/curves.js'
import { length, unit } from '../geometry/common.js'
import { editPath, setEditPath } from './source.js'
import { geometry } from './geometry.js'

export const isNodeMode = (mode) => mode === 'nodes' || mode === 'cuts'

// Selection lives only for this exact path. Replacing the path (e.g. by
// simplifying it) invalidates references to the previous anchors.
export function nodeEdit(s, item) {
  const edit = s.nodeEdit
  const cutIndex = s.mode === 'cuts' ? s.cutIndex : undefined
  const d = editPath(item, cutIndex)
  if (edit?.item === item && edit.d === d && edit.cutIndex === cutIndex) return edit
  return (s.nodeEdit = { item, cutIndex, d, contours: editablePath(d), selected: new Set() })
}

export function applyNodes(edit) {
  const d = nodesPath(edit.contours, (x, y) => x + ' ' + y)
  if (d === edit.d) return false
  const { item, cutIndex } = edit
  if (cutIndex !== undefined && editPath(item, cutIndex) !== edit.d) return false
  setEditPath(item, d, cutIndex)
  edit.d = d
  return true
}

export function insertNode(edit, position) {
  const contour = splitSegment(edit.d, position)
  if (!contour) return false
  edit.contours[position.part] = contour
  edit.selected.clear()
  edit.selected.add(contour.nodes[position.index + 1])
  return applyNodes(edit)
}

export function shiftNodes(edit, dx, dy) {
  if (!edit.selected.size || (!dx && !dy) || !Number.isFinite(dx + dy)) return false
  for (const n of edit.selected) {
    n.x += dx
    n.y += dy
    for (const side of ['in', 'out']) {
      n[side + 'X'] += dx
      n[side + 'Y'] += dy
    }
  }
  return applyNodes(edit)
}

// Scale all contours about the same center. Keep the anchor objects so the
// current selection and its tangent handles survive each step.
export function scaleNodes(edit, factor, origin) {
  if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return false
  if (!origin) {
    const { x, y, w, h } = geometry({ d: edit.d }).inkBounds
    if (!w && !h) return false
    origin = { x: x + w / 2, y: y + h / 2 }
  }
  for (const [axis, center] of Object.entries(origin)) {
    const keys = [axis, 'in' + axis.toUpperCase(), 'out' + axis.toUpperCase()]
    for (const { nodes } of edit.contours)
      for (const node of nodes)
        for (const key of keys) node[key] = center + (node[key] - center) * factor
  }
  return applyNodes(edit)
}

export function hasHandles(node) {
  return node.inX !== node.x || node.inY !== node.y || node.outX !== node.x || node.outY !== node.y
}

export function setNodeType(edit, curved) {
  let changed = false
  for (const { nodes, closed } of edit.contours) {
    for (const [index, node] of nodes.entries()) {
      if (!edit.selected.has(node) || hasHandles(node) === curved) continue
      const { x, y } = node
      if (!curved) {
        Object.assign(node, { inX: x, inY: y, outX: x, outY: y })
      } else {
        const previous = index > 0 ? nodes[index - 1] : closed ? nodes.at(-1) : node
        const next = nodes[index + 1] ?? (closed ? nodes[0] : node)
        const left = length(previous, node)
        const right = length(node, next)
        if (!left && !right) continue
        // Aim along the neighboring anchors. A path that doubles back has
        // no such direction, so use the available segment instead.
        const direction = length(previous, next)
          ? unit(previous, next)
          : right
            ? unit(node, next)
            : unit(previous, node)
        const incoming = Math.min(left, 2 * (right || left)) / 3
        const outgoing = Math.min(right, 2 * (left || right)) / 3
        Object.assign(node, {
          inX: x - direction.x * incoming,
          inY: y - direction.y * incoming,
          outX: x + direction.x * outgoing,
          outY: y + direction.y * outgoing,
        })
      }
      changed = true
    }
  }
  return changed && applyNodes(edit)
}

// Keep the subpath order (including holes and per-contour colors). Reject
// the entire operation if even one affected contour would collapse.
export function deletionLimit({ contours, selected }) {
  for (const { nodes, closed } of contours) {
    const min = closed ? 3 : 2
    let count = nodes.length
    for (const n of nodes) if (selected.has(n) && --count < min) return min
  }
  return 0
}

export function deleteNodes(edit) {
  if (!edit.selected.size || deletionLimit(edit)) return false
  for (const c of edit.contours) {
    const keep = c.nodes.filter((n) => !edit.selected.has(n))
    if (keep.length === c.nodes.length) continue
    c.nodes = keep
    // The surviving anchors retain their own handles, including the two
    // sides of the new segment. Open ends have no outward handle.
    if (!c.closed) {
      const a = keep[0],
        b = keep.at(-1)
      a.inX = a.x
      a.inY = a.y
      b.outX = b.x
      b.outY = b.y
    }
  }
  edit.selected.clear()
  return applyNodes(edit)
}
