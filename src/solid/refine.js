import { maxClayVertices } from './clay.js'
import { edgeKey } from './mesh.js'

// Split shared long edges once on both incident faces, then redistribute
// the samples along the surface. Do not weld nearby fingers or close holes.
export function refineClay(skin) {
  const { faces } = skin
  let vertices = skin.vertices.slice()
  const mask = skin.mask?.slice()
  const splits = skin.splits?.slice() ?? []
  const edges = new Map()
  for (const face of faces)
    for (let k = 0; k < 3; k++) {
      const a = face[k],
        b = face[(k + 1) % 3],
        key = edgeKey(a, b)
      if (edges.has(key)) continue
      const p = vertices[a],
        q = vertices[b]
      edges.set(key, { a, b, key, length: Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) })
    }
  const sorted = [...edges.values()].sort((a, b) => b.length - a.length)
  const threshold = sorted[Math.floor(sorted.length / 2)].length * 1.85
  const split = new Map()
  for (const { a, b, key, length } of sorted) {
    if (length <= threshold || vertices.length >= maxClayVertices) break
    split.set(key, vertices.length)
    splits.push(key)
    vertices.push(vertices[a].map((v, k) => (v + vertices[b][k]) / 2))
    if (mask) mask.push(mask[a] || mask[b])
  }
  const refined = []
  function divide(face) {
    for (let i = 0; i < 3; i++) {
      const a = face[i],
        b = face[(i + 1) % 3],
        c = face[(i + 2) % 3]
      const mid = split.get(edgeKey(a, b))
      if (mid === undefined) continue
      divide([a, mid, c])
      divide([mid, b, c])
      return
    }
    refined.push(face)
  }
  for (const face of faces) divide(face)
  if (refined.length > maxClayVertices * 3) throw new Error('표면이 이미 충분히 촘촘해요.')
  const rings = vertices.map(() => [])
  for (const [a, b, c] of refined) {
    rings[a].push([b, c])
    rings[b].push([c, a])
    rings[c].push([a, b])
  }
  for (let pass = 0; pass < 2; pass++)
    vertices = vertices.map((p, i) => {
      const ring = rings[i]
      if (mask?.[i] || !ring.length) return p
      const n = [0, 0, 0],
        delta = [0, 0, 0]
      for (const [a, b] of ring) {
        const q = vertices[a],
          r = vertices[b]
        for (let k = 0; k < 3; k++) {
          const u = (k + 1) % 3,
            v = (k + 2) % 3
          n[k] += (q[u] - p[u]) * (r[v] - p[v]) - (q[v] - p[v]) * (r[u] - p[u])
          delta[k] += (q[k] - p[k]) / ring.length
        }
      }
      const norm = n[0] ** 2 + n[1] ** 2 + n[2] ** 2
      if (!norm) return p
      const along = (n[0] * delta[0] + n[1] * delta[1] + n[2] * delta[2]) / norm
      return p.map((v, k) => v + 0.5 * (delta[k] - n[k] * along))
    })
  return { ...skin, vertices, faces: refined, mask, splits }
}
