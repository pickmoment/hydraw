import paper from 'paper'
import { displacement, prepareWarpPath, warpPath } from '../geometry/warp.js'
import { editPath, isPen, setEditPath } from './source.js'

export const canWarp = (items) =>
  items.length > 0 &&
  items.every(
    (item) =>
      item.d && !item.raster && !item.text && (!item.m || new paper.Matrix(item.m).isInvertible()),
  )

// Each item keeps its local coordinates and transform. Masks, partial fills
// and brushwork follow the same deformation as the editable path.
function warpSource(item, normalize, offsets) {
  const source = { ...item }
  const m = item.m ? new paper.Matrix(item.m) : new paper.Matrix()
  const local = m.inverted()
  const uv = normalize.appended(m)
  const scale = Math.hypot(m.a, m.b, m.c, m.d)
  const paths = new Map()
  function map(p) {
    const unit = uv.transform(p.x, p.y)
    const { x, y } = displacement(offsets, unit.x, unit.y)
    return { x: p.x + local.a * x + local.c * y, y: p.y + local.b * x + local.d * y }
  }
  function path(d) {
    if (!paths.has(d)) paths.set(d, prepareWarpPath(d))
    return warpPath(paths.get(d), map, scale)
  }
  function paint(face) {
    const changes = {}
    if (face.touches)
      changes.touches = face.touches.map((touch) => ({
        ...touch,
        points: touch.points.map(map),
        ...(touch.clip && { clip: path(touch.clip) }),
      }))
    if (face.underpaint)
      changes.underpaint = face.underpaint.map((coat) => ({ ...coat, ...paint(coat) }))
    const g = face.gradient
    if (g?.x1 != null) {
      const a = map({ x: g.x1, y: g.y1 }),
        b = map({ x: g.x2, y: g.y2 })
      if (a.x !== b.x || a.y !== b.y)
        changes.gradient = {
          ...g,
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          angle: ((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 360) % 360,
        }
    }
    return changes
  }
  return (reset) => {
    if (reset) return source
    const result = { ...source, ...paint(source) }
    const d = path(editPath(source))
    if (isPen(source)) setEditPath(result, d)
    else result.d = d
    if (source.cuts) result.cuts = source.cuts.map(path)
    if (source.patches) result.patches = source.patches.map((p) => ({ ...p, ...paint(p), d: path(p.d) }))
    return result
  }
}

// Keep the same cage over successive drags, always sampling the original
// curves. A different selection or an external edit starts a fresh cage.
export function createWarp(items, corners) {
  const [a, b, , d] = corners
  const normalize = new paper.Matrix(b.x - a.x, b.y - a.y, d.x - a.x, d.y - a.y, a.x, a.y).inverted()
  if (!normalize) return
  const offsets = Array.from({ length: 8 }, () => ({ x: 0, y: 0 }))
  const sources = items.map((item) => warpSource(item, normalize, offsets))
  let current = items.map((item) => ({ ...item }))
  function point(u, v) {
    const delta = displacement(offsets, u, v)
    return {
      x: a.x + u * (b.x - a.x) + v * (d.x - a.x) + delta.x,
      y: a.y + u * (b.y - a.y) + v * (d.y - a.y) + delta.y,
    }
  }
  function matches(next) {
    return (
      next.length === items.length &&
      next.every(
        (item, k) =>
          items[k] === item && Object.keys(current[k]).every((key) => item[key] === current[k][key]),
      )
    )
  }
  function apply(index, delta, dividers) {
    offsets[index] = delta
    const reset = offsets.every(({ x, y }) => !x && !y)
    current = sources.map((render) => render(reset))
    if (dividers) {
      const paths = dividers.slice()
      items.forEach((item, k) => (paths[item.index] = current[k].d))
      return paths
    }
    items.forEach((item, k) => Object.assign(item, current[k]))
  }
  return { point, offsets, matches, apply }
}
