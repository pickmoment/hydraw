const eps = 1e-7

// Clip a parametric line in screen space to three barycentric half-planes.
function clip(t, x, y, dx, dy, lo, hi, keepCoincident = false) {
  const u = t.ux * (x - t.a[0]) + t.uy * (y - t.a[1])
  const v = t.vx * (x - t.a[0]) + t.vy * (y - t.a[1])
  const du = t.ux * dx + t.uy * dy,
    dv = t.vx * dx + t.vy * dy
  for (let k = 0; k < 3; k++) {
    const base = k === 0 ? u : k === 1 ? v : 1 - u - v
    const slope = k === 0 ? du : k === 1 ? dv : -du - dv
    if (slope > 1e-12) lo = Math.max(lo, -base / slope)
    else if (slope < -1e-12) hi = Math.min(hi, -base / slope)
    else if (base < -1e-10) return
    else if (keepCoincident && base < 1e-10) {
      const p = k === 0 ? t.b : k === 1 ? t.c : t.a
      if (dx * (p[1] - y) - dy * (p[0] - x) < 0) return
    }
    if (lo >= hi - eps) return
  }
  return [lo, hi]
}

const depth = (t, x, y) => t.a[3] + (x - t.a[0]) * t.zx + (y - t.a[1]) * t.zy

// The light terminator is where interpolated surface illumination crosses
// zero. Use the same samples as the shaded preview and clip like any edge.
export function terminator(body, bodies) {
  const edges = []
  for (const { a, b, c, la, lb, lc } of body.triangles) {
    if (Math.min(la, lb, lc) >= 0 || Math.max(la, lb, lc) < 0) continue
    const edge = []
    function crossing(p, q, u, v) {
      if (u < 0 === v < 0) return
      const k = u / (u - v)
      edge.push(p.map((n, i) => n + (q[i] - n) * k))
    }
    crossing(a, b, la, lb)
    crossing(b, c, lb, lc)
    crossing(c, a, lc, la)
    edges.push(edge)
  }
  return visible(edges, body, bodies)
}

// Cut each edge where another surface covers it. Comparing projective
// depth makes this exact even when one end pierces the covering face.
export function visible(edges, body, bodies, union = false, hidden = null, second = null) {
  if (!edges.length) return edges
  const result = []
  const covers = bodies.filter(
    (b) =>
      ((b !== body && b !== second) || b.concave) &&
      b.left <= body.right &&
      b.right >= body.left &&
      b.top <= body.bottom &&
      b.bottom >= body.top,
  )
  if (!covers.length) return edges
  for (const edge of edges) {
    const [a, b] = edge
    const x = a[0],
      y = a[1],
      z = a[3],
      dx = b[0] - x,
      dy = b[1] - y,
      dz = b[3] - z
    const cut = []
    const far = Math.min(z, b[3])
    const left = Math.min(x, b[0]),
      right = Math.max(x, b[0]),
      top = Math.min(y, b[1]),
      bottom = Math.max(y, b[1])
    let covered = false
    for (const cover of covers) {
      const wins = cover.order > body.order && cover !== second
      cover.visit(left, right, top, bottom, (t) => {
        if (
          union &&
          cover === body &&
          (t.a === a || t.b === a || t.c === a) &&
          (t.a === b || t.b === b || t.c === b)
        )
          return
        if (!union && far > t.near + eps) return
        let lo = 0,
          hi = 1
        if (!union) {
          const start = depth(t, x, y) - z + (wins ? eps : -eps)
          const slope = t.zx * dx + t.zy * dy - dz
          if (start <= 0 && start + slope <= 0) return
          if (start < 0) lo = -start / slope
          else if (start + slope < 0) hi = -start / slope
        }
        const interval = clip(t, x, y, dx, dy, lo, hi, union && !wins)
        if (interval) {
          if (interval[0] < eps && interval[1] > 1 - eps) return (covered = true)
          cut.push(interval)
        }
      })
      if (covered) break
    }
    if (covered) hidden?.push(edge)
    else if (!cut.length) result.push(edge)
    else {
      const at = (s) => [x + dx * s, y + dy * s, 0, z + dz * s]
      let last = 0
      cut.sort((a, b) => a[0] - b[0])
      for (const [lo, hi] of cut) {
        if (lo > last + eps) result.push([at(last), at(lo)])
        if (hidden && hi > last + eps) hidden.push([at(Math.max(lo, last)), at(hi)])
        last = Math.max(last, hi)
      }
      if (last < 1 - eps) result.push([at(last), b])
    }
  }
  return result
}

// Where solids intersect the boundary is often neither object's silhouette.
// Intersect the two depth planes, then clip the line to both triangles.
export function intersections(body, other, bodies) {
  if (
    body.left >= other.right ||
    body.right <= other.left ||
    body.top >= other.bottom ||
    body.bottom <= other.top
  )
    return []
  const edges = []
  for (const a of body.triangles) {
    other.visit(a.left, a.right, a.top, a.bottom, (b) => {
      if (a.far > b.near || b.far > a.near) return
      const nx = a.zx - b.zx,
        ny = a.zy - b.zy,
        m = nx * nx + ny * ny
      if (m < 1e-14) return
      const offset = (depth(b, a.a[0], a.a[1]) - a.a[3]) / m
      const x = a.a[0] + offset * nx,
        y = a.a[1] + offset * ny
      const norm = Math.sqrt(m)
      const dx = ny / norm,
        dy = -nx / norm
      const first = clip(a, x, y, dx, dy, -Infinity, Infinity)
      if (!first) return
      const both = clip(b, x, y, dx, dy, first[0], first[1])
      if (!both) return
      const at = (s) => [x + s * dx, y + s * dy, 0, depth(a, x + s * dx, y + s * dy)]
      edges.push([at(both[0]), at(both[1])])
    })
  }
  return visible(edges, body, bodies, false, null, other)
}
