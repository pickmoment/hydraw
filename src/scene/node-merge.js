import { applyNodes } from './node-edit.js'
import { editPath } from './source.js'

// Keep the incoming and outgoing tangents relative to the surviving anchor.
function joined(a, b, at) {
  const x = at?.x ?? (a.x + b.x) / 2
  const y = at?.y ?? (a.y + b.y) / 2
  return {
    x,
    y,
    inX: x + (a.inX - a.x),
    inY: y + (a.inY - a.y),
    outX: x + (b.outX - b.x),
    outY: y + (b.outY - b.y),
  }
}

function reversed(nodes) {
  // Keep identities so other endpoint pairs still refer to the right nodes.
  for (const n of nodes) {
    const { inX, inY, outX, outY } = n
    Object.assign(n, { inX: outX, inY: outY, outX: inX, outY: inY })
  }
  return nodes.toReversed()
}

const endpoint = (c, i) => !c.closed && (i === 0 || i === c.nodes.length - 1)
const minimum = (c) => (c.closed ? 3 : 2)
const separateColors = (edit) => edit.cutIndex === undefined && !!edit.item.contourFills

// A single path cannot represent a branch. Only adjacent anchors or two
// free ends can be welded without dropping intervening segments.
function pair(edit, selection) {
  if (selection.size !== 2) return
  const found = []
  for (const c of edit.contours)
    for (const [i, n] of c.nodes.entries()) if (selection.has(n)) found.push([c, i])
  if (found.length !== 2) return
  const [[a, i], [b, j]] = found
  if (a === b) {
    if (a.nodes.length <= minimum(a)) return
    if (j === i + 1) return { a, b, i, j }
    if (i === 0 && j === a.nodes.length - 1 && j >= 3) return { a, b, i, j, close: true }
  } else if (!separateColors(edit) && endpoint(a, i) && endpoint(b, j)) return { a, b, i, j }
}

export const canMergeNodes = (edit) => !!pair(edit, edit.selected)

function weld(edit, { a, b, i, j, close }, at) {
  if (a !== b) {
    const left = i === 0 ? reversed(a.nodes) : a.nodes
    const right = j === 0 ? b.nodes : reversed(b.nodes)
    const node = joined(left.at(-1), right[0], at)
    a.nodes = [...left.slice(0, -1), node, ...right.slice(1)]
    edit.contours.splice(edit.contours.indexOf(b), 1)
    return node
  }
  if (close) {
    a.closed = true
    const node = joined(a.nodes.pop(), a.nodes[0], at)
    a.nodes[0] = node
    return node
  }
  const node = joined(a.nodes[i], a.nodes[j], at)
  a.nodes.splice(i, 2, node)
  return node
}

function merge(edit, plan, at) {
  if (!plan || editPath(edit.item, edit.cutIndex) !== edit.d) return false
  const node = weld(edit, plan, at)
  edit.selected = new Set([node])
  edit.multi = false
  return applyNodes(edit)
}

export function mergeNodes(edit) {
  return merge(edit, pair(edit, edit.selected))
}

// The target stays fixed when dropping a single anchor. Compare in screen
// pixels, including the item's non-uniform scale and canvas zoom.
export function mergeDroppedNode(edit, scale) {
  if (edit.selected.size !== 1) return false
  const [moving] = edit.selected
  const [a, b, c, d] = edit.item.m ?? [1, 0, 0, 1]
  let best = 4,
    target,
    plan
  for (const contour of edit.contours)
    for (const n of contour.nodes) {
      if (n === moving) continue
      const dx = n.x - moving.x,
        dy = n.y - moving.y
      const distance = Math.hypot(a * dx + c * dy, b * dx + d * dy) * scale
      if (distance > best) continue
      const candidate = pair(edit, new Set([moving, n]))
      if (!candidate) continue
      best = distance
      target = n
      plan = candidate
      if (!distance) break
    }
  return merge(edit, plan, target)
}

const same = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6
// Equal endpoints can still draw a loop if either control point departs
// from the anchor. Only discard a segment with no visible geometry.
const emptySegment = (a, b) =>
  same(a, b) && Math.hypot(a.outX - a.x, a.outY - a.y, b.inX - b.x, b.inY - b.y) < 1e-6

export function mergeOverlaps(edit) {
  if (editPath(edit.item, edit.cutIndex) !== edit.d) return 0
  let count = 0
  for (const c of edit.contours) {
    const kept = []
    let remaining = c.nodes.length
    for (const node of c.nodes) {
      if (kept.length && remaining > minimum(c) && emptySegment(kept.at(-1), node)) {
        kept.push(joined(kept.pop(), node))
        remaining--
        count++
      } else kept.push(node)
    }
    if (kept.length !== c.nodes.length) c.nodes = kept
    if (kept.length >= 4 && (c.closed ? emptySegment : same)(kept.at(-1), kept[0])) {
      weld(edit, { a: c, b: c, close: true })
      count++
    }
  }
  // Join matching open ends in the same item, never unrelated closed shapes.
  if (!separateColors(edit)) {
    const ends = new Map()
    for (const c of edit.contours) {
      if (c.closed || c.nodes.length < 2) continue
      for (const n of [c.nodes[0], c.nodes.at(-1)]) {
        const key = n.x + ',' + n.y
        const list = ends.get(key) ?? []
        list.push(n)
        ends.set(key, list)
      }
    }
    for (const list of ends.values()) {
      if (list.length !== 2) continue
      const plan = pair(edit, new Set(list))
      if (plan) {
        weld(edit, plan)
        count++
      }
    }
  }
  if (!count) return 0
  edit.selected.clear()
  return applyNodes(edit) ? count : 0
}
