import { projectPoint, projectionScale, screenDelta } from './project.js'

// Intersect the same front triangles that were rasterized. Undo the
// perspective division before interpolating positions on the actual mesh.
export function pickClay(body, view, x, y) {
  let closest = -Infinity,
    hit
  body.visit(x, x, y, y, (t) => {
    const dx = x - t.a[0],
      dy = y - t.a[1]
    const u = t.ux * dx + t.uy * dy,
      v = t.vx * dx + t.vy * dy
    if (u < -1e-7 || v < -1e-7 || u + v > 1.0000001) return
    const z = t.a[3] + dx * t.zx + dy * t.zy
    if (z <= closest) return
    closest = z
    const { vertices, faces } = body.item.sculpt
    const [a, c, b] = faces[t.face]
    const wa = (1 - u - v) * projectionScale(view, t.a[2]),
      wb = u * projectionScale(view, t.b[2]),
      wc = v * projectionScale(view, t.c[2])
    const sum = wa + wb + wc
    const point = vertices[a].map((n, i) => (n * wa + vertices[b][i] * wb + vertices[c][i] * wc) / sum)
    const seed = wa >= wb && wa >= wc ? a : wb >= wc ? b : c
    hit = { seed, point, depth: z / sum }
  })
  return hit
}

// Flood only the connected, similarly oriented side of the picked
// surface, so a nearby finger or the back of a sheet stays untouched.
function footprint(body, hit, radius, falloff) {
  const { seed, point } = hit
  const { vertices } = body.item.sculpt
  const normals = body.normals[0]
  const axis = normals[seed]
  const result = []
  const queue = new Set([seed])
  for (const i of queue) {
    const n = normals[i]
    const dot = axis[0] * n[0] + axis[1] * n[1] + axis[2] * n[2]
    if (dot <= 0) continue
    const p = vertices[i]
    const distance = Math.hypot(p[0] - point[0], p[1] - point[1], p[2] - point[2])
    const t = Math.min(1, (1 - distance / radius) / falloff)
    if (t <= 0) continue
    result.push([i, t * t * (3 - 2 * t) * Math.min(1, dot * 2)])
    for (const j of body.neighbors[i]) queue.add(j)
  }
  // At high zoom a small brush may fit entirely inside one triangle.
  // Still allow a fine adjustment to the nearest corner.
  return result.length ? result : [[seed, 1]]
}

// Mirror in model coordinates, even when the opposite cheek is hidden.
// Require an actual nearby surface facing the reflected direction.
function mirrorHit(body, hit, r) {
  const { vertices, axisX } = body.item.sculpt
  const [x, y, z] = hit.point
  const mx = 2 * axisX - x
  const normals = body.normals[0]
  const n = normals[hit.seed]
  const p = vertices[hit.seed]
  let best = Math.max((r * 0.4) ** 2, 1.5 * ((p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2))
  let seed = -1
  for (let i = 0; i < vertices.length; i++) {
    const q = vertices[i]
    const d = (q[0] - mx) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2
    if (d > best) continue
    const m = normals[i]
    if (-m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0.25) continue
    best = d
    seed = i
  }
  if (seed >= 0) return { point: [mx, y, z], seed }
}

export function mirrorCursor(body, view, x, y, radius) {
  if (!body?.item.sculpt.symmetry) return
  const hit = pickClay(body, view, x, y)
  if (!hit) return
  const r = radius / projectionScale(view, hit.depth)
  const other = mirrorHit(body, hit, r)
  if (!other) return
  const [px, py, z] = projectPoint(other.point, view)
  return { x: px, y: py, radius: r * projectionScale(view, z) }
}

function brushArea(body, hit, r, falloff, masking) {
  const { symmetry, mask } = body.item.sculpt
  const area = new Map()
  for (const [i, w] of footprint(body, hit, r, falloff))
    if (masking || !mask?.[i]) area.set(i, [i, w, 1])
  const other = symmetry && mirrorHit(body, hit, r)
  if (other) {
    for (const [i, w] of footprint(body, other, r, falloff)) {
      if (!masking && mask?.[i]) continue
      // Give overlapping footprints one application. Horizontal pull
      // cancels at the centre instead of tearing the seam.
      const first = area.get(i)?.[1] ?? 0
      area.set(i, [i, Math.max(w, first), (first - w) / (first + w)])
    }
  }
  return [...area.values()]
}

export function penStrength(event, enabled) {
  if (!enabled || event.pointerType !== 'pen') return 1
  // Pointer-up reports zero pressure. Retain the last contact sample.
  return event.pressure > 0 ? 0.15 + 0.85 * event.pressure : undefined
}

// One stroke uses a frozen picking surface and immutable vertex arrays.
// History shares topology and all vertices outside the brush footprint.
export function startStroke(body, view, x, y, { brush, radius, strength, falloff }, pressure = 1) {
  const start = pickClay(body, view, x, y)
  if (!start) return
  const base = body.item.sculpt
  const worldRadius = (depth) => radius / projectionScale(view, depth)
  if (brush === 'pull') {
    const area = brushArea(body, start, worldRadius(start.depth), falloff, false)
    return (px, py, force = pressure) => {
      pressure = force
      const dx = px - x,
        dy = py - y
      if (!area.length || (!dx && !dy)) return base
      const delta = screenDelta(dx, dy, view, start.depth)
      const vertices = base.vertices.slice()
      for (const [i, w, sign] of area)
        vertices[i] = vertices[i].map(
          (v, k) => v + delta[k] * w * strength * force * (k === 0 ? sign : 1),
        )
      return { ...base, vertices }
    }
  }
  let current = base
  const masking = brush === 'protect' || brush === 'erase'
  function dab(hit, force) {
    if (!hit) return
    const r = worldRadius(hit.depth)
    const area = brushArea(body, hit, r, falloff, masking)
    if (!area.length) return
    if (masking) {
      const value = Number(brush === 'protect')
      if (!area.some(([i]) => (current.mask?.[i] ?? 0) !== value)) return
      const mask = current.mask?.slice() ?? Array(base.vertices.length).fill(0)
      for (const [i] of area) mask[i] = value
      current = { ...base, mask: mask.includes(1) ? mask : undefined }
      return
    }
    const old = current.vertices
    const vertices = old.slice()
    for (const [i, w] of area) {
      if (brush === 'smooth') {
        const adj = body.neighbors[i]
        vertices[i] = old[i].map((v, k) => {
          const average = adj.reduce((s, j) => s + old[j][k], 0) / adj.length
          return v + (average - v) * w * strength * force
        })
      } else {
        const amount = (brush === 'press' ? -1 : 1) * w * strength * force * r * 0.16
        vertices[i] = old[i].map((v, k) => v + amount * body.normals[0][i][k])
      }
    }
    current = { ...base, vertices }
  }
  dab(start, pressure)
  // Distance-based spacing keeps a fast swipe and slow drag comparable.
  const spacing = Math.max(2, radius * 0.27)
  let remaining = spacing
  return (px, py, force = pressure) => {
    const dx = px - x,
      dy = py - y
    const length = Math.hypot(dx, dy)
    while (remaining <= length) {
      const t = remaining / length
      dab(pickClay(body, view, x + dx * t, y + dy * t), pressure + (force - pressure) * t)
      remaining += spacing
    }
    remaining -= length
    pressure = force
    x = px
    y = py
    return current
  }
}
