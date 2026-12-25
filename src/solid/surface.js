import { solidMesh, edgeKey } from './mesh.js'

function normalize(v) {
  const m = Math.hypot(...v) || 1
  return v.map((k) => k / m)
}

function normal(a, b, c) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    z = b[2] - a[2]
  const u = c[0] - a[0],
    v = c[1] - a[1],
    w = c[2] - a[2]
  return normalize([y * w - z * v, z * u - x * w, x * v - y * u])
}

// Keep topology and smooth normals across camera changes and translations.
const cache = new Map()
const clayTopology = new WeakMap()
let lastClay
function clayGeometry({ vertices, faces }) {
  if (lastClay?.vertices === vertices) return lastClay
  let topology = clayTopology.get(faces)
  if (!topology) {
    const edges = new Map()
    const neighbors = vertices.map(() => [])
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i]
      for (let j = 0; j < 3; j++) {
        const a = f[j],
          b = f[(j + 1) % 3],
          key = edgeKey(a, b)
        const e = edges.get(key)
        if (e) e.second = i
        else {
          edges.set(key, { a, b, first: i, second: -1 })
          neighbors[a].push(b)
          neighbors[b].push(a)
        }
      }
    }
    topology = { edges: [...edges.values()], neighbors, patches: new Uint8Array(faces.length) }
    clayTopology.set(faces, topology)
  }
  const normals = vertices.map(() => [0, 0, 0])
  for (const f of faces) {
    const n = normal(vertices[f[0]], vertices[f[1]], vertices[f[2]])
    for (const i of f) {
      normals[i][0] += n[0]
      normals[i][1] += n[1]
      normals[i][2] += n[2]
    }
  }
  lastClay = { ...topology, vertices, faces, normals: [normals.map(normalize)], apex: -1 }
  return lastClay
}

function geometry({ type, size, rotation, taper, thickness }) {
  const spec = { type, size, rotation, taper, thickness }
  const key = JSON.stringify(spec)
  if (cache.has(key)) return cache.get(key)
  const { vertices, faces, patches, guides, apex, bevelNormals } = solidMesh(spec)
  const edges = new Map()
  const normals = []
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i]
    const n = normal(vertices[f[0]], vertices[f[1]], vertices[f[2]])
    const group = (normals[patches[i]] ??= [])
    for (let j = 0; j < 3; j++) {
      const a = f[j],
        b = f[(j + 1) % 3],
        id = edgeKey(a, b)
      const v = (group[a] ??= [0, 0, 0])
      for (let k = 0; k < 3; k++) v[k] += n[k]
      const e = edges.get(id)
      if (e) {
        e.second = i
        e.hard = patches[i] !== patches[e.first]
      } else edges.set(id, { a, b, first: i, second: -1, hard: false, guide: guides.has(id) })
    }
  }
  if (bevelNormals.length) normals[0] = bevelNormals
  const mesh = {
    vertices,
    faces,
    patches,
    apex,
    edges: [...edges.values()],
    normals: normals.map((row) => row.map(normalize)),
  }
  if (cache.size >= 48) cache.delete(cache.keys().next().value)
  cache.set(key, mesh)
  return mesh
}

export function projectedVertices(item, project, vertices = geometry(item).vertices) {
  const [x, y, z] = item.position
  return vertices.map((p) => project([x + p[0], y + p[1], z + p[2]]))
}

export function surface(item, project, light, showGuides, xray) {
  const { vertices, faces, patches, edges, normals, apex, neighbors } = item.sculpt
    ? clayGeometry(item.sculpt)
    : geometry(item)
  const points = projectedVertices(item, project, vertices)
  const intensities =
    light && normals.map((row) => row.map((n) => n[0] * light[0] + n[1] * light[1] + n[2] * light[2]))
  const triangles = [],
    rims = [],
    lines = [],
    guides = [],
    back = []
  const plane = item.type === 'plane'
  const front = new Uint8Array(faces.length)
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  for (const p of points) {
    left = Math.min(left, p[0])
    right = Math.max(right, p[0])
    top = Math.min(top, p[1])
    bottom = Math.max(bottom, p[1])
  }
  // Keep projected triangles clockwise in SVG's y-down coordinates.
  for (let i = 0; i < faces.length; i++) {
    const [i0, i1, i2] = faces[i]
    const a = points[i0]
    let b = points[i2],
      c = points[i1]
    let det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    const flip = det < 0
    if (plane && flip) {
      b = points[i1]
      c = points[i2]
      det = -det
    }
    if (det < 1e-9) continue
    front[i] = flip ? 2 : 1
    const ux = (c[1] - a[1]) / det,
      uy = (a[0] - c[0]) / det
    const vx = (a[1] - b[1]) / det,
      vy = (b[0] - a[0]) / det
    const dz1 = b[3] - a[3],
      dz2 = c[3] - a[3]
    const zx = ux * dz1 + vx * dz2,
      zy = uy * dz1 + vy * dz2
    const l = intensities?.[patches[i]]
    // A cone's apex has a different normal for every generating line.
    triangles.push({
      face: i,
      a,
      b,
      c,
      ux,
      uy,
      vx,
      vy,
      zx,
      zy,
      la: l ? (flip ? -l[i0] : l[i0]) : 0,
      lb: l ? (flip ? -l[i1] : l[i2]) : 0,
      lc: l ? (flip ? -l[i2] : i1 === apex ? (l[i0] + l[i2]) / 2 : l[i1]) : 0,
      left: Math.min(a[0], b[0], c[0]),
      right: Math.max(a[0], b[0], c[0]),
      top: Math.min(a[1], b[1], c[1]),
      bottom: Math.max(a[1], b[1], c[1]),
      near: Math.max(a[3], b[3], c[3]),
      far: Math.min(a[3], b[3], c[3]),
    })
  }
  for (const e of edges) {
    const count = Number(!!front[e.first]) + Number(!!front[e.second])
    const target = count === 1 ? rims : e.hard ? lines : showGuides && e.guide ? guides : null
    if (target && (count || xray)) {
      // Orient the rim with its interior on the right, including planes
      // viewed from below, to distinguish touching and coincident edges.
      const forward = front[e.first] === 1 || front[e.second] === 2
      const edge = forward ? [points[e.a], points[e.b]] : [points[e.b], points[e.a]]
      ;(count ? target : back).push(edge)
    }
  }
  if (plane && !triangles.length) {
    // Even exactly edge-on, a sheet must remain visible and selectable.
    const axis = right - left > bottom - top ? 0 : 1
    points.sort((a, b) => a[axis] - b[axis])
    rims.push([points[0], points.at(-1)])
  }
  // Keep exact line and triangle tests local. A triangle spanning tiles
  // is visited only once, in the first tile shared with the query bounds.
  const count = triangles.length > 400 ? 16 : 4
  const sx = count / (right - left || 1)
  const sy = count / (bottom - top || 1)
  const bin = (n) => Math.max(0, Math.min(count - 1, Math.floor(n)))
  const bins = Array.from({ length: count * count }, () => [])
  for (const t of triangles) {
    t.col = bin((t.left - left) * sx)
    t.row = bin((t.top - top) * sy)
    const lastX = bin((t.right - left) * sx)
    const lastY = bin((t.bottom - top) * sy)
    for (let y = t.row; y <= lastY; y++) for (let x = t.col; x <= lastX; x++) bins[y * count + x].push(t)
  }
  const visit = (x1, x2, y1, y2, fn) => {
    if (x1 > right || x2 < left || y1 > bottom || y2 < top) return
    const col = bin((x1 - left) * sx),
      row = bin((y1 - top) * sy)
    const lastX = bin((x2 - left) * sx),
      lastY = bin((y2 - top) * sy)
    for (let y = row; y <= lastY; y++)
      for (let x = col; x <= lastX; x++)
        for (const t of bins[y * count + x]) {
          if ((x > col && x !== t.col) || (y > row && y !== t.row)) continue
          if (x1 > t.right || x2 < t.left || y1 > t.bottom || y2 < t.top) continue
          if (fn(t)) return
        }
  }
  return {
    item,
    neighbors,
    normals,
    triangles,
    rims,
    lines,
    guides,
    back,
    visit,
    left,
    right,
    top,
    bottom,
    concave: item.type === 'torus' || item.type === 'pipe' || !!item.sculpt,
  }
}
