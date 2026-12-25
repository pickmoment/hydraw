import paper from 'paper'
import { appendGuides, rewriteGuides } from '../scene/part-groups.js'

const path = (d) => new paper.Path({ pathData: d, insert: false })
export function guideBounds(layer, indices) {
  return indices.map((i) => path(layer.dividers[i]).bounds).reduce((a, b) => a.unite(b))
}

// Derive anchors from each live group so imported and hand-drawn parts
// snap in exactly the same way, even after a move or a resize.
export function attachmentSites(layer) {
  return (layer.parts ?? []).flatMap(({ indices }) => {
    const box = guideBounds(layer, indices)
    return [box.center, box.topCenter, box.bottomCenter, box.leftCenter, box.rightCenter]
  })
}

export function layoutPart(part, options, doc, point, sites = [], zoom = 1, target = null) {
  const { pair = false, scale = 1, mirror = false, snap = true } = options
  const { width, height } = part.size
  const spacing = options.spacing ?? 0.5
  const span = pair ? 2 + spacing : 1
  let x = point.x,
    y = point.y
  let factor = scale
  let match
  if (target) {
    factor = target.width > 0 ? target.width / (width * span) : target.height / height
  } else if (snap) {
    let distance = Infinity
    for (const site of sites) {
      const d = Math.hypot(site.x - x, site.y - y)
      if (d < distance && d <= 18 / zoom) {
        distance = d
        match = site
      }
    }
    if (match) {
      x = match.x
      y = match.y
    }
  }
  if (!target) factor = Math.min(factor, doc.width / (width * span), doc.height / height)
  const matrices = [mirror]
  if (pair) matrices.push(!mirror)
  return {
    match,
    matrices: matrices.map((flip, i) =>
      new paper.Matrix()
        .translate(x + (pair ? (i - 0.5) * (1 + spacing) * width * factor : 0), y)
        .scale(flip ? -factor : factor, factor)
        .translate(-width / 2, -height / 2),
    ),
  }
}

export function materializePart(part, layout) {
  const dividers = [],
    parts = []
  const groups = part.groups ?? [{ source: 'custom', indices: part.dividers.map((_, i) => i) }]
  for (const m of layout.matrices) {
    const start = dividers.length
    for (const d of part.dividers) dividers.push(path(d).getPathData(m, 8))
    for (const { source, indices } of groups)
      parts.push({ source, indices: indices.map((i) => i + start) })
  }
  return { dividers, parts }
}

export function flipGuides(layer, indices, axis) {
  const { center } = guideBounds(layer, indices)
  const m = new paper.Matrix().scale(axis === 'x' ? -1 : 1, axis === 'y' ? -1 : 1, center)
  const paths = layer.dividers.slice()
  for (const i of indices) paths[i] = path(paths[i]).getPathData(m, 8)
  layer.dividers = paths
}

export function combineGuides(layer, indices, trim) {
  const selected = new Set(indices)
  const shapes = indices
    .map((i) => path(layer.dividers[i]))
    .filter((p) => p.closed && Math.abs(p.area) > 1e-8)
  if (!shapes.length || (!trim && shapes.length < 2)) return
  const outline = shapes.reduce((a, b) => a.unite(b, { insert: false }))
  const contours = (item) =>
    (item.children ?? [item]).filter((p) => p.length > 1e-7).map((p) => p.getPathData(null, 8))
  const changes = new Map()
  if (trim) {
    // Subtract without tracing the mask perimeter: an occluded loop becomes
    // one or more open strokes. The foreground itself supplies the boundary.
    layer.dividers.forEach((d, i) => {
      if (selected.has(i)) return
      const p = path(d)
      if (!p.bounds.intersects(outline.bounds)) return
      const visible = p.subtract(outline, { insert: false, trace: false })
      if (Math.abs(visible.length - p.length) > 1e-7) changes.set(i, contours(visible))
    })
    if (!changes.size) return
    const map = rewriteGuides(layer, changes)
    return indices.map((i) => map[i][0])
  }
  const merged = contours(outline)
  if (!merged.length) return
  // Leave detail strokes that are not themselves closed untouched.
  for (const i of indices) {
    const p = path(layer.dividers[i])
    if (p.closed && Math.abs(p.area) > 1e-8) changes.set(i, [])
  }
  rewriteGuides(layer, changes)
  return appendGuides(layer, merged, [{ source: 'custom', indices: merged.map((_, i) => i) }])
}
