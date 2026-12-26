import { rotation } from './mesh.js'

export const maxClayVertices = 16000
export class ClayError extends Error {}
const axes = [0, 1, 2]
const length = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z)
const outside = (x, y, z) =>
  length(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(0, Math.max(x, y, z))

// Evaluate each primitive in its own frame. Distances are approximate for
// stretched shapes, but the zero sets follow the assembly's actual sizes.
export function field(item, step) {
  const { type, taper, thickness } = item
  const [w, h, d] = item.size.map((n) => n / 2)
  const r = Math.min(w, d)
  const cap = Math.min(h, r)
  if (type === 'box' || type === 'plane') {
    const radius = type === 'box' ? cap * taper : 0
    const height = type === 'plane' ? step * 1.35 : h
    return (x, y, z) =>
      outside(Math.abs(x) - w + radius, Math.abs(y) - height + radius, Math.abs(z) - d + radius) - radius
  }
  if (type === 'sphere')
    return (x, y, z) => Math.max((length(x / w, y / h, z / d) - 1) * cap, -y - h * (1 - taper))
  if (type === 'capsule')
    return (x, y, z) => (length(x / w, Math.max(0, Math.abs(y) - h + cap) / cap, z / d) - 1) * cap
  if (type === 'torus') {
    const tube = thickness / 2
    return (x, y, z) =>
      (length((length(x / w, z / d) - 1 + tube) / tube, y / h) - 1) * Math.min(tube * r, h)
  }
  if (type === 'pipe') {
    // Closest point on the circular centreline used in pipeMesh, clamped
    // at the two end planes. Work in coordinates along/across the diagonal.
    const half = ((1 - taper) * Math.PI) / 4
    const span = 1 - thickness * Math.SQRT1_2 * Math.cos(half)
    const middle = -thickness * Math.SQRT1_2 * Math.sin(half)
    const radius = half ? span / Math.sin(half) : 0
    const base = radius * Math.cos(half)
    return (x, y, z) => {
      const along = Math.abs(y / h - x / w) / 2
      const rise = (x / w + y / h) / 2 - middle
      const radial = half ? length(along, rise + base) - radius : rise
      const end = (along - span) * Math.cos(half) - rise * Math.sin(half)
      return Math.max(
        (length((Math.SQRT2 * radial) / thickness, z / d) - 1) * Math.min(thickness * Math.min(w, h), d),
        end * Math.SQRT2 * Math.min(w, h),
      )
    }
  }
  const slope = type === 'cone' ? (1 - taper) / (2 * h) : 0
  return (x, y, z) => Math.max((length(x / w, z / d) - 1 + (y + h) * slope) * r, Math.abs(y) - h)
}

export function bounds(item, transform) {
  const rotate = rotation(item.rotation)
  let basis = axes.map((i) => rotate(axes.map((j) => Number(i === j))))
  if (transform) {
    const position = transform(item.position)
    basis = basis.map((v) =>
      transform(v.map((n, k) => n + item.position[k])).map((n, k) => n - position[k]),
    )
    item = { ...item, position }
  }
  const extent = axes.map((i) => basis.reduce((s, b, j) => s + (Math.abs(b[i]) * item.size[j]) / 2, 0))
  return { item, basis, extent }
}

// Surface nets. One vertex per crossed cell, placed at the average of
// its edge crossings. Each crossed grid edge then connects four cells.
function extract(values, dims, origin, step, passes) {
  const [nx, ny, nz] = dims
  const strides = [1, nx, nx * ny]
  const corners = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, i >> 2])
  const offsets = corners.map(([x, y, z]) => x + y * nx + z * nx * ny)
  const edges = []
  for (let i = 0; i < 8; i++) for (const axis of axes) if (!corners[i][axis]) edges.push([i, axis])
  const cells = new Uint32Array(values.length)
  const vertices = [],
    faces = []
  // Adjacent cells share a YZ face. Read its four corner signs only once.
  const plane = nx * ny
  function faceMask(i) {
    return (
      (values[i] < 0) |
      ((values[i + nx] < 0) << 1) |
      ((values[i + plane] < 0) << 2) |
      ((values[i + plane + nx] < 0) << 3)
    )
  }
  for (let z = 0; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++) {
      let index = nx * (y + ny * z)
      let right = faceMask(index)
      for (let x = 0; x < nx - 1; x++, index++) {
        const left = right
        right = faceMask(index + 1)
        if (left === right && (left === 0 || left === 0b1111)) continue
        const inside = values[index] < 0
        if (vertices.length >= maxClayVertices)
          throw new ClayError('표면이 너무 복잡해요. 도형 수를 줄여 보세요.')
        const point = [0, 0, 0]
        let count = 0
        for (const [i, axis] of edges) {
          const a = values[index + offsets[i]],
            b = values[index + offsets[i] + strides[axis]]
          if (a < 0 === b < 0) continue
          count++
          for (let k = 0; k < 3; k++) point[k] += corners[i][k]
          point[axis] += a / (a - b)
        }
        const a = (cells[index] = vertices.length)
        point[0] = origin[0] + (x + point[0] / count) * step
        point[1] = origin[1] + (y + point[1] / count) * step
        point[2] = origin[2] + (z + point[2] / count) * step
        vertices.push(point)
        for (const axis of axes) {
          if (values[index + strides[axis]] < 0 === inside) continue
          const u = strides[(axis + 1) % 3],
            v = strides[(axis + 2) % 3]
          const b = cells[index - u],
            c = cells[index - u - v],
            d = cells[index - v]
          if (inside) faces.push([a, b, c], [a, c, d])
          else faces.push([a, d, c], [a, c, b])
        }
      }
    }
  // Relax the quad edges (excluding the triangulation diagonals) to remove
  // grid ripples without pulling a surface preferentially along one axis.
  const degree = new Uint8Array(vertices.length)
  const sums = new Float64Array(vertices.length * 3)
  function addNeighbor(i, j) {
    const point = vertices[j]
    sums[3 * i] += point[0]
    sums[3 * i + 1] += point[1]
    sums[3 * i + 2] += point[2]
    degree[i]++
  }
  for (let pass = 0; pass < passes; pass++) {
    sums.fill(0)
    degree.fill(0)
    for (let i = 0; i < faces.length; i += 2) {
      const [a, b, c] = faces[i],
        d = faces[i + 1][2]
      addNeighbor(a, b)
      addNeighbor(b, c)
      addNeighbor(c, d)
      addNeighbor(d, a)
    }
    // All neighbors have been read, so the same vertices can be reused.
    for (let i = 0; i < vertices.length; i++) {
      const p = vertices[i]
      for (let k = 0; k < 3; k++) p[k] = p[k] * 0.5 + (0.5 * sums[3 * i + k]) / degree[i]
    }
  }
  return { vertices, faces }
}

// Freeze the mirror plane before any strokes change the silhouette.
export function clayCenterX(vertices) {
  let left = Infinity,
    right = -Infinity
  for (const [x] of vertices) {
    left = Math.min(left, x)
    right = Math.max(right, x)
  }
  return (left + right) / 2
}

export function mergeClay(items, blend = 0.5, cutters = []) {
  const { vertices, faces } = sampleClay(items, blend, cutters)
  return { vertices, faces, blend, cutters: [...cutters], axisX: clayCenterX(vertices), symmetry: false }
}

export function sampleClay(items, blend, cutters, transforms, grid) {
  if (!items.length) throw new Error('조립에서 도형을 먼저 추가하세요.')
  const cut = new Set(cutters)
  const frame = (item) => bounds(item, transforms?.get(item.id))
  const parts = items.filter((item) => !cut.has(item.id)).map(frame)
  if (!parts.length) throw new Error('깎을 몸체로 쓸 도형을 하나 이상 남겨 주세요.')
  const min = axes.map((i) => Math.min(...parts.map(({ item, extent }) => item.position[i] - extent[i])))
  const span = axes.map(
    (i) => Math.max(...parts.map(({ item, extent }) => item.position[i] + extent[i])) - min[i],
  )
  // Bound both voxel count and expected surface area for interactive use.
  const [a, b, c] = span
  const step = grid?.step ?? Math.max(Math.max(...span) / 84, Math.sqrt((a * b + b * c + c * a) / 3750))
  const width = blend * step * 6
  const padding = Math.ceil(width / step) + 4
  // Posing retains the rest lattice to keep untouched areas stationary.
  const dims = span.map((n) => Math.ceil(n / step) + 2 * padding + (grid ? 2 : 1))
  const origin = span.map((n, i) =>
    grid
      ? grid.origin[i] + (Math.floor((min[i] - grid.origin[i]) / step) - padding) * step
      : min[i] + (n - (dims[i] - 1) * step) / 2,
  )
  if (dims[0] * dims[1] * dims[2] > 1500000) throw new ClayError('포즈의 범위가 너무 넓어요.')
  const values = new Float32Array(dims[0] * dims[1] * dims[2]).fill(Infinity)
  const tools = items.filter((item) => cut.has(item.id)).map(frame)
  for (const { item, basis, extent } of [...parts, ...tools]) {
    const subtract = cut.has(item.id)
    const sdf = field(item, step)
    const [u, v, w] = basis
    const offset = origin.map((n, i) => n - item.position[i])
    const limits = extent.map((n) => n + width + step * 3)
    const start = axes.map((i) => Math.max(0, Math.floor((-offset[i] - limits[i]) / step)))
    const end = axes.map((i) => Math.min(dims[i] - 1, Math.ceil((limits[i] - offset[i]) / step)))
    let sampled = false,
      touched = false
    for (let k = start[2]; k <= end[2]; k++)
      for (let j = start[1]; j <= end[1]; j++) {
        const y = offset[1] + j * step,
          z = offset[2] + k * step
        let index = start[0] + dims[0] * (j + k * dims[1])
        for (let i = start[0]; i <= end[0]; i++, index++) {
          const x = offset[0] + i * step
          // Bound the blend for very anisotropic shapes, including repeated
          // overlapping pieces. Keep a full layer of air around the lattice.
          const d = Math.max(
            sdf(
              x * u[0] + y * u[1] + z * u[2],
              x * v[0] + y * v[1] + z * v[2],
              x * w[0] + y * w[1] + z * w[2],
            ),
            Math.abs(x) - extent[0] - 2 * step,
            Math.abs(y) - extent[1] - 2 * step,
            Math.abs(z) - extent[2] - 2 * step,
          )
          if (d < 0) sampled = true
          const old = values[index]
          if (subtract) {
            if (old < 0 && d < 0) touched = true
            values[index] = Math.max(old, -d)
            continue
          }
          const mix = Math.max(0, width - Math.abs(old - d))
          values[index] = Math.min(old, d) - (mix ? (mix * mix) / (4 * width) : 0)
        }
      }
    if (subtract && transforms) continue
    if (subtract && !touched)
      throw new ClayError('빼기 도형이 몸체와 겹치도록 위치나 크기를 조절하세요.')
    if (!sampled)
      throw new ClayError('너무 작은 도형이 있어요. 크기를 키우거나 도형 사이를 좁혀 보세요.')
  }
  const mesh = extract(values, dims, origin, step, blend ? 3 : 1)
  if (!mesh.vertices.length) throw new ClayError('빼고 남은 부분이 없어요. 빼기 도형을 작게 조절하세요.')
  return { ...mesh, grid: { step, origin } }
}
