import paper from 'paper'

// A glyph may be drawn with overlapping strokes (ㅏ), separate components
// (ㅇ and ㄴ), and counter-wound holes. Work on the original contours, in
// local coordinates, so changing color never flattens a curve.
export function connectedGlyphContours(d, point) {
  if (!paper.project) paper.setup([1200, 900])
  const { children } = new paper.CompoundPath({ pathData: d, insert: false })
  const seed = new paper.Point(point.x, point.y)
  const paths = children.filter((c) => c.segments.length)
  if (paths.length !== children.length || paths.length !== d.split('M').length - 1) return null
  const area = paths.map((c) => Math.abs(c.area))
  let start = -1
  const links = paths.map(() => [])
  const join = (a, b) => {
    links[a].push(b)
    links[b].push(a)
  }
  const parent = paths.map(() => -1)
  for (const [i, path] of paths.entries()) {
    if (path.contains(seed) && (start < 0 || area[i] < area[start])) start = i
    for (let j = 0; j < i; j++) {
      const other = paths[j]
      if (!path.bounds.intersects(other.bounds, 1e-7)) continue
      // Item.intersects also returns true for pure containment.
      if (path.getIntersections(other).length) {
        join(i, j)
        continue
      }
      const [inner, outer] = area[i] < area[j] ? [i, j] : [j, i]
      if (
        (parent[inner] < 0 || area[outer] < area[parent[inner]]) &&
        paths[outer].contains(paths[inner].firstSegment.point)
      )
        parent[inner] = outer
    }
  }
  if (start < 0) return null
  // Attach a counter to its painted shell. A separate island in a hole
  // begins a new component because the surrounding winding there is zero.
  for (const [i, outer] of parent.entries()) {
    let winding = 0
    for (let a = outer; a >= 0; a = parent[a]) winding += paths[a].clockwise ? 1 : -1
    if (winding) join(i, outer)
  }
  const selected = new Set([start])
  for (const i of selected) for (const j of links[i]) selected.add(j)
  return selected
}
