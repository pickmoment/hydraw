import { strokePath, blobPath } from '../geometry/index.js'
import { penLine, penOutline } from '../geometry/pen.js'

export const isPen = (i) => !!(i.spine || i.points?.length)
export const sourceKind = (i) => (i.text ? 'text' : i.balls ? 'blob' : isPen(i) ? 'pen' : 'path')
export function editPath(i, cutIndex) {
  if (cutIndex !== undefined) return i.cuts?.[cutIndex] ?? ''
  return i.spine || (i.points?.length ? penLine(i.points, i.smoothing) : i.d)
}

export function setEditPath(i, d, cutIndex) {
  if (cutIndex !== undefined) {
    if (i.cuts?.[cutIndex]) i.cuts = i.cuts.with(cutIndex, d)
  } else if (isPen(i)) {
    i.spine = d
    i.penMode = 'edited'
    refresh(i)
  } else {
    detachSource(i)
    i.d = d
  }
}

// Text shaping is asynchronous. Its producer supplies the same portable
// outline (d) as the synchronous tools below, even when opened offline.
export function refresh(i) {
  if (i.balls) i.d = blobPath(i.balls, i.blend, i.roundness)
  else if (i.penMode) {
    if (i.penMode === 'free' || i.penMode === 'line')
      i.spine = penLine(i.points, i.penMode === 'line' ? 0 : i.smoothing)
    i.d = penOutline(i)
  } else if (i.points) i.d = strokePath(i.points, i.size, i.smoothing, i.tip)
}

// All points are local. Replacing the editable source never bakes the matrix
// into coordinates or changes layer order. Only an explicit bake consumes cuts.
export function detachSource(i) {
  delete i.text
  delete i.balls
  delete i.blend
  delete i.roundness
  delete i.blobOutline
  delete i.points
  delete i.spine
  delete i.penMode
  delete i.penStyle
  delete i.size
  delete i.smoothing
  delete i.tip
}

// A live, untransformed blob accepts additional balls in document space.
// Keep that editing capability through a canvas resize when it has no
// attached local paint or cuts. All other sources use the object matrix.
export function resizeLiveBlob(i, { x, y, scale }) {
  if (!i.balls || i.m || i.patches || i.cuts || i.gradient?.x1 != null || i.pattern) return false
  i.balls = i.balls.map((b) => ({
    ...b,
    x: x + b.x * scale,
    y: y + b.y * scale,
    r: b.r * scale,
    ...(b.ry == null ? {} : { ry: b.ry * scale }),
  }))
  refresh(i)
  return true
}
