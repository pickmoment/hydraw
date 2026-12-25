import { pipeMesh } from './pipe.js'

const rad = Math.PI / 180
const sides = 48
const circle = Array.from({ length: sides }, (_, i) => {
  const angle = (2 * Math.PI * i) / sides
  return [Math.cos(angle), Math.sin(angle)]
})

export function rotation([rx = 0, ry = 0, rz = 0] = []) {
  const [cx, cy, cz] = [rx, ry, rz].map((a) => Math.cos(rad * a))
  const [sx, sy, sz] = [rx, ry, rz].map((a) => Math.sin(rad * a))
  return ([x, y, z]) => {
    const y1 = cx * y - sx * z
    const z1 = sx * y + cx * z
    const x2 = cy * x + sy * z1
    return [cz * x2 - sz * y1, sz * x2 + cz * y1, cy * z1 - sy * x]
  }
}

export const edgeKey = (a, b) => Math.min(a, b) * 65536 + Math.max(a, b)

// Shared by snapping and projection. A patch is a smooth surface, so a
// change of patch along an edge indicates a crease. Triangles wind outwards.
export function solidMesh(item) {
  const { type, position = [0, 0, 0], size, thickness = 0.36 } = item
  const [w, h, d] = size.map((x) => x / 2)
  const rotate = rotation(item.rotation)
  let apex = -1
  const bevelNormals = []
  const vertices = [],
    faces = [],
    patches = [],
    guides = new Set()
  const vertex = (x, y, z) => {
    const p = rotate([x, y, z])
    return vertices.push([p[0] + position[0], p[1] + position[1], p[2] + position[2]]) - 1
  }
  function triangle(a, b, c, patch) {
    if (a === b || a === c || b === c) return
    faces.push([a, b, c])
    patches.push(patch)
  }
  function quad(a, b, c, e, patch = 0) {
    triangle(a, b, c, patch)
    triangle(a, c, e, patch)
  }
  const guide = (a, b) => guides.add(edgeKey(a, b))

  if (type === 'box' || type === 'plane') {
    // Split the faces at their midpoints for exact construction lines.
    // Adding a radius expands a smaller core box with cylindrical edges
    // and spherical corners. Each face owns half of its adjoining bevels.
    const half = [w, h, d]
    const radius = type === 'box' ? Math.min(...half) * (item.taper ?? 0) : 0
    const steps = radius ? 7 : 1
    const points = new Map()
    for (let face = 0; face < 6; face++) {
      if (type === 'plane' && face !== 2) continue
      const axis = Math.floor(face / 2)
      const sign = face % 2 ? -1 : 1
      const at = (u, v) => {
        const p = []
        p[axis] = type === 'plane' ? 0 : steps * sign
        p[(axis + 1) % 3] = u * sign
        p[(axis + 2) % 3] = v
        const key = p.map((n, i) => (radius === half[i] && Math.abs(n) === 1 ? 0 : n)).join(',')
        if (!points.has(key)) {
          const normal = p.map((n) => Math.sign(n) * Math.max(0, Math.abs(n) - 1))
          const k = radius / (Math.hypot(...normal) || 1)
          const id = vertex(...p.map((n, i) => Math.sign(n) * (half[i] - radius) + k * normal[i]))
          points.set(key, id)
          if (radius) bevelNormals[id] = rotate(normal)
        }
        return points.get(key)
      }
      for (let u = -steps; u < steps; u++)
        for (let v = -steps; v < steps; v++) {
          const a = at(u, v),
            b = at(u + 1, v),
            c = at(u + 1, v + 1),
            e = at(u, v + 1)
          // Split each spherical corner along its shorter diagonal. The
          // opposite split creates a shallow fold visible at grazing angles.
          if (radius && u < 0 !== v < 0) quad(b, c, e, a)
          else quad(a, b, c, e, radius ? 0 : face)
          if (!u) guide(a, e)
          if (!v) guide(a, b)
        }
    }
  } else {
    const ring = (y, r) =>
      r < 1e-9
        ? Array(sides).fill(vertex(0, y, 0))
        : circle.map(([x, z]) => vertex(x * w * r, y, z * d * r))
    function band(a, b, patch = 0) {
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides
        quad(a[i], b[i], b[j], a[j], patch)
        if (i % (sides / 4) === 0) guide(a[i], b[i])
      }
    }
    const crossSection = (row) => row.forEach((n, i) => guide(n, row[(i + 1) % sides]))

    if (type === 'pipe') {
      pipeMesh(item, { circle, sides, vertex, band, crossSection, w, h, d })
    } else if (type === 'torus') {
      const rows = circle.map(([x, z]) =>
        circle.map(([u, v]) => {
          const r = 1 - (thickness / 2) * (1 - u)
          return vertex(w * x * r, h * v, d * z * r)
        }),
      )
      for (let i = 0; i < sides; i++) {
        band(rows[i], rows.at(i - 1))
        if (i % (sides / 4) === 0) crossSection(rows[i])
      }
    } else if (type === 'cylinder' || type === 'cone') {
      const r = type === 'cone' ? (item.taper ?? 0) : 1
      const bottom = ring(-h, 1),
        top = ring(h, r),
        mid = ring(0, (1 + r) / 2)
      if (!r) apex = top[0]
      band(ring(-h, 0), bottom, 1)
      band(bottom, mid)
      band(mid, top)
      if (r) band(top, ring(h, 0), 2)
      crossSection(mid)
    } else {
      const cap = type === 'capsule' ? Math.min(w, h, d) : h
      const mid = ring(0, 1)
      crossSection(mid)
      for (const sign of [-1, 1]) {
        let prev = mid
        if (sign === -1 && type === 'sphere' && item.taper) {
          const angle = Math.asin(1 - item.taper)
          const steps = Math.ceil((angle * sides) / (2 * Math.PI))
          for (let i = 1; i <= steps; i++) {
            const a = (angle * i) / steps
            const row = ring(-h * Math.sin(a), Math.cos(a))
            band(row, prev)
            prev = row
          }
          band(ring(-h * (1 - item.taper), 0), prev, 1)
          continue
        }
        for (let i = cap === h ? 1 : 0; i <= sides / 4; i++) {
          const [r, y] = circle[i]
          const row = ring(sign * (h - cap + cap * y), r)
          if (sign > 0) band(prev, row)
          else band(row, prev)
          if (!i) crossSection(row)
          prev = row
        }
      }
    }
  }
  return { vertices, faces, patches, guides, apex, bevelNormals }
}
