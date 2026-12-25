import { length, reducePoints, smoothNodes } from './common.js'
import { nodesPath } from './path-data.js'

// Marching squares. A shared grid edge has a single integer ID, even where
// the intersection is exactly on a vertex. Keep the interior on the right
// so islands inside a fill have the opposite winding from the exterior.
export function trace(field, w, h, level, ox, oy, step) {
  const next = new Map()
  for (let y = 0; y < h - 1; ++y) {
    for (let i = y * w, stop = i + w - 1; i < stop; ++i) {
      const a = field[i],
        b = field[i + 1],
        c = field[i + w + 1],
        d = field[i + w]
      const type = (a > level) | ((b > level) << 1) | ((c > level) << 2) | ((d > level) << 3)
      if (!type || type === 15) continue
      const top = i * 2,
        right = top + 3,
        bottom = top + 2 * w,
        left = top + 1
      switch (type) {
        case 1:
          next.set(top, left)
          break
        case 2:
          next.set(right, top)
          break
        case 3:
          next.set(right, left)
          break
        case 4:
          next.set(bottom, right)
          break
        case 5:
          if (a + b + c + d > 4 * level) next.set(top, right).set(bottom, left)
          else next.set(top, left).set(bottom, right)
          break
        case 6:
          next.set(bottom, top)
          break
        case 7:
          next.set(bottom, left)
          break
        case 8:
          next.set(left, bottom)
          break
        case 9:
          next.set(top, bottom)
          break
        case 10:
          if (a + b + c + d > 4 * level) next.set(right, bottom).set(left, top)
          else next.set(right, top).set(left, bottom)
          break
        case 11:
          next.set(right, bottom)
          break
        case 12:
          next.set(left, right)
          break
        case 13:
          next.set(top, right)
          break
        case 14:
          next.set(left, top)
          break
      }
    }
  }
  const loops = []
  for (const start of next.keys()) {
    let key = start
    const points = []
    do {
      const i = key >> 1,
        vertical = key & 1
      const t = (level - field[i]) / (field[i + (vertical ? w : 1)] - field[i])
      const p = {
        x: ox + ((i % w) + (vertical ? 0 : t)) * step,
        y: oy + (Math.floor(i / w) + (vertical ? t : 0)) * step,
      }
      if (!points.length || length(p, points.at(-1)) > 0.001) points.push(p)
      const cursor = key
      key = next.get(key)
      next.delete(cursor)
    } while (key !== undefined && key !== start)
    if (key === start && points.length >= 3) loops.push(points)
  }
  return loops
}

export function outline(points, tolerance, smooth) {
  const simple = reducePoints([...points, points[0]], tolerance)
  simple.pop()
  if (simple.length < 3) return ''
  return nodesPath([{ nodes: smoothNodes(simple, smooth, true), closed: true }])
}
