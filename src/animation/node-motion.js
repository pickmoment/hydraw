import { editablePath, nodesPath } from '../geometry/curves.js'
import { editPath, setEditPath } from '../scene/source.js'
import { jumpLift, progress } from './easing.js'
import { geometry, transformedBounds } from '../scene/geometry.js'

export const entrances = {
  fade: '서서히 나타나기',
  left: '화면 왼쪽에서 들어오기',
  right: '화면 오른쪽에서 들어오기',
  top: '화면 위에서 들어오기',
  bottom: '화면 아래에서 들어오기',
  cut: '끝 셀에서 바로 나타나기',
}

const identity = [1, 0, 0, 1, 0, 0]
export function itemBounds(item) {
  const shape = geometry(item)
  const bounds = item.text && item.d ? shape.inkBounds : shape.bounds
  return item.m ? transformedBounds(bounds, ...item.m) : bounds
}

export const canTween = (item) => !!item.d && !item.raster && !item.text
// Cache only immutable endpoints. Intermediate drawings never enter the file.
const paths = new WeakMap()
function contours(item) {
  if (!paths.has(item)) paths.set(item, editablePath(editPath(item)))
  return paths.get(item)
}

function pathPair(item, target) {
  if (
    !canTween(item) ||
    !canTween(target) ||
    !!item.spine !== !!target.spine ||
    editPath(item) === editPath(target)
  )
    return null
  const a = contours(item)
  const b = contours(target)
  // The node editor preserves contour and anchor order when moving points.
  // Never remap a hole or pair unrelated anchors after a topology change.
  if (
    !a.length ||
    a.length !== b.length ||
    a.some((c, i) => c.closed !== b[i].closed || c.nodes.length !== b[i].nodes.length)
  )
    return null
  return { a, b }
}

const mix = (from, to, t) => from + (to - from) * t
function interpolatePath({ a, b }, t) {
  return nodesPath(
    a.map(({ closed, nodes }, i) => ({
      closed,
      nodes: nodes.map((from, j) => {
        const to = b[i].nodes[j]
        return {
          x: mix(from.x, to.x, t),
          y: mix(from.y, to.y, t),
          inX: mix(from.inX, to.inX, t),
          inY: mix(from.inY, to.inY, t),
          outX: mix(from.outX, to.outX, t),
          outY: mix(from.outY, to.outY, t),
        }
      }),
    })),
  )
}

// Pair immutable endpoints once per transition. A split or an undo may put
// a different start before the same destination, so check both item arrays.
const pairs = new WeakMap()
function transition(start, end) {
  const cached = pairs.get(end)
  if (cached?.start === start) return cached
  const targets = new Map(end.map((item) => [item.id, item]))
  const changes = []
  for (let i = 0; i < start.length; i++) {
    const item = start[i],
      target = targets.get(item.id)
    targets.delete(item.id)
    if (!target || item === target) continue
    const path = pathPair(item, target)
    const a = item.m ?? identity,
      b = target.m ?? identity
    const moved = a[4] !== b[4] || a[5] !== b[5]
    const from = item.opacity ?? 1,
      to = target.opacity ?? 1
    if (path || moved || from !== to) changes.push({ i, path, a, b, moved, from, to })
  }
  const depths = []
  if (targets.size)
    end.forEach((item, i) => {
      if (targets.has(item.id)) depths.push(i)
    })
  const pair = { start, changes, added: [...targets.values()], depths }
  pairs.set(end, pair)
  return pair
}

// Move all new strokes by one offset so a drawing enters as a single piece.
function entering(items, style, t, { width, height }) {
  if (style === 'fade') return items.map((item) => ({ ...item, opacity: (item.opacity ?? 1) * t }))
  let dx = 0,
    dy = 0
  for (const item of items) {
    const { x, y, w, h } = itemBounds(item)
    if (style === 'left') dx = Math.min(dx, -x - w)
    if (style === 'right') dx = Math.max(dx, width - x)
    if (style === 'top') dy = Math.min(dy, -y - h)
    if (style === 'bottom') dy = Math.max(dy, height - y)
  }
  return items.map((item) => {
    const m = (item.m ?? identity).slice()
    m[4] += dx * (1 - t)
    m[5] += dy * (1 - t)
    return { ...item, m }
  })
}

export function tweenCel(start, end, index, base) {
  const t = progress(end.nodeEase, (index - start.index) / (end.index - start.index))
  if (end.nodeEase.type === 'step') {
    // Switch the complete drawing, including additions, deletions and stacking order.
    return { ...(t ? end : start), index, nodeEase: end.nodeEase, entrance: end.entrance }
  }
  const { changes, added, depths } = transition(start.items, end.items)
  const showNew = added.length && end.entrance && end.entrance !== 'cut'
  const jump = end.nodeEase.type === 'jump'
  let items = changes.length || jump ? start.items.slice() : start.items
  for (const { i, path, a, b, moved, from, to } of changes) {
    const item = { ...items[i] }
    // For pen strokes this regenerates the outline from the deformed spine.
    if (path) setEditPath(item, interpolatePath(path, t))
    if (moved) {
      item.m = a.slice()
      item.m[4] = mix(a[4], b[4], t)
      item.m[5] = mix(a[5], b[5], t)
    }
    if (from !== to) item.opacity = mix(from, to, t)
    items[i] = item
  }
  // An omitted entrance keeps the single-frame cut of older projects.
  if (showNew) {
    const incoming = entering(added, end.entrance, t, base)
    // Merge by destination depth without repeatedly shifting the existing items.
    const merged = new Array(items.length + incoming.length)
    let j = 0
    for (let i = 0; i < merged.length; i++) merged[i] = i === depths[j] ? incoming[j++] : items[i - j]
    items = merged
  }
  if (jump) {
    const lift = end.nodeEase.height * jumpLift(t)
    for (const [i, item] of items.entries()) {
      if (item.workOnly) continue
      const m = (item.m ?? identity).slice()
      m[5] -= lift
      items[i] = { ...item, m }
    }
  }
  return {
    ...start,
    index,
    nodeEase: end.nodeEase,
    entrance: end.entrance,
    items,
  }
}
