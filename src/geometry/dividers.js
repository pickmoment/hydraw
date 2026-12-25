import paper from 'paper'
import { eraserPath } from './stroke.js'

// Keep the original outlines intact until release. Subtract each swept tip
// from the surviving centerlines, without adding edges around the eraser.
export function dividerEraser(paths, radius) {
  const pieces = paths.map((d) => [new paper.Path({ pathData: d, insert: false })])
  const cuts = new Map()
  return (from, to) => {
    const tip = new paper.Path({ pathData: eraserPath([from, to], radius * 2), insert: false })
    for (const [index, group] of pieces.entries()) {
      let changed = false
      const next = group.flatMap((path) => {
        if (!path.bounds.intersects(tip.bounds)) return path
        const result = path.subtract(tip, { trace: false, insert: false })
        if (result.length >= path.length - 1e-6) return path
        changed = true
        return (result.children ?? [result]).filter((p) => p.length > 1e-4)
      })
      if (changed) {
        pieces[index] = next
        cuts.set(
          index,
          next.map((p) => p.pathData),
        )
      }
    }
    return cuts
  }
}

// A divider cuts connections between neighbouring pixel centres. It never
// occupies a pixel, so both sides can be painted right up to the same edge.
export function dividerEdges(paths, w, h, pad, existing) {
  if (!paths?.length) return
  const edges = existing ?? new Uint8Array(w * h)
  function cross(x0, y0, x1, y1, vertical) {
    if (y1 < y0) return cross(x1, y1, x0, y0, vertical)
    const limit = vertical ? w : h
    const start = Math.max(0, Math.ceil(y0 - 0.5) + pad)
    const end = Math.min(limit, Math.ceil(y1 - 0.5) + pad)
    for (let j = start; j < end; j++) {
      const x = x0 + ((j + 0.5 - pad - y0) * (x1 - x0)) / (y1 - y0)
      const k = Math.ceil(x - 0.5) + pad
      if (k <= 0 || k >= (vertical ? h : w)) continue
      const i = vertical ? k * w + j : j * w + k
      if (vertical) {
        edges[i] |= 4
        edges[i - w] |= 8
      } else {
        edges[i] |= 1
        edges[i - 1] |= 2
      }
    }
  }
  for (const d of paths) {
    const path = new paper.Path({ pathData: d, insert: false })
    path.flatten(0.2)
    for (const curve of path.curves) {
      const a = curve.point1,
        b = curve.point2
      // Break exact pixel-centre ties in the same direction on both axes.
      // Otherwise a 45-degree line could leave alternating escapes.
      const dx = 1e-7,
        dy = 1e-9
      cross(a.x + dx, a.y + dy, b.x + dx, b.y + dy, false)
      cross(a.y + dy, a.x + dx, b.y + dy, b.x + dx, true)
    }
  }
  return edges
}
