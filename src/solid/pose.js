import { bounds, field, sampleClay, ClayError } from './clay.js'
import { rotation } from './mesh.js'

// Bind the rest skin to its two closest original solids. The transition
// width follows the thinner piece so fingers do not move with the torso.
let binding
function weights({ items, sculpt }) {
  if (binding?.vertices === sculpt.vertices && binding.items === items) return binding.weights
  const parts = items
    .filter((item) => !sculpt.cutters?.includes(item.id))
    .map((item) => {
      const {
        basis: [u, v, w],
      } = bounds(item)
      const sdf = field(item, 1)
      const [cx, cy, cz] = item.position
      return {
        id: item.id,
        width: Math.min(...item.size) * 0.32,
        distance(p) {
          const x = p[0] - cx,
            y = p[1] - cy,
            z = p[2] - cz
          return sdf(
            x * u[0] + y * u[1] + z * u[2],
            x * v[0] + y * v[1] + z * v[2],
            x * w[0] + y * w[1] + z * w[2],
          )
        },
      }
    })
  const weights = sculpt.vertices.map((p) => {
    let a,
      b,
      first = Infinity,
      second = Infinity
    for (const part of parts) {
      const d = part.distance(p)
      if (d < first) {
        b = a
        second = first
        a = part
        first = d
      } else if (d < second) {
        b = part
        second = d
      }
    }
    if (!b) return [a.id, null, 0]
    const t = 0.5 * Math.max(0, 1 - (second - first) / Math.min(a.width, b.width))
    return [a.id, b.id, t * t * (3 - 2 * t)]
  })
  binding = { items, vertices: sculpt.vertices, weights }
  return weights
}

// Sweep sculpt offsets into the new pose. Re-sampling the underlying
// solids exposes previously welded surfaces when a limb leaves the torso.
let rest
function reproject(scene, transforms, move) {
  const { items, sculpt } = scene
  if (rest?.items !== items || rest.faces !== sculpt.faces) {
    const source = sampleClay(items, sculpt.blend, sculpt.cutters)
    for (const key of sculpt.splits ?? []) {
      const a = source.vertices[Math.floor(key / 65536)],
        b = source.vertices[key % 65536]
      if (!a || !b) return
      source.vertices.push(a.map((n, k) => (n + b[k]) / 2))
    }
    if (source.vertices.length !== sculpt.vertices.length) return
    rest = { items, faces: sculpt.faces, source }
  }
  const { grid, vertices } = rest.source
  const mesh = sampleClay(items, sculpt.blend, sculpt.cutters, transforms, grid)
  const bins = new Map()
  const radius = grid.step * 2.1
  const index = (x, y, z) => x + 1024 * (y + 1024 * z)
  let changed = false
  vertices.forEach((p, i) => {
    const q = move(p, i),
      target = move(sculpt.vertices[i], i)
    const delta = target.map((n, k) => n - q[k])
    if (delta.some((n) => Math.abs(n) > 1e-8)) changed = true
    const key = index(...q.map((n) => Math.floor(n / radius)))
    if (!bins.has(key)) bins.set(key, [])
    bins.get(key).push({ q, delta })
  })
  if (changed)
    mesh.vertices = mesh.vertices.map((p) => {
      const [x, y, z] = p.map((n) => Math.floor(n / radius))
      let a = 0,
        b = 0,
        c = 0,
        sum = 0
      for (let i = x - 1; i <= x + 1; i++)
        for (let j = y - 1; j <= y + 1; j++)
          for (let k = z - 1; k <= z + 1; k++) {
            const bin = bins.get(index(i, j, k))
            if (!bin) continue
            for (const { q, delta } of bin) {
              const d =
                ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2) / (radius * radius)
              if (d >= 1) continue
              const w = (1 - d) ** 2 / (d + 1e-10)
              a += w * delta[0]
              b += w * delta[1]
              c += w * delta[2]
              sum += w
            }
          }
      const scale = 1 / Math.max(0.35, sum)
      return [p[0] + a * scale, p[1] + b * scale, p[2] + c * scale]
    })
  return mesh
}

// Compose rotations in rest coordinates, child first. Keep the brush
// mesh and assembly untouched so posing never accumulates distortions.
let preview
export function poseClay(scene) {
  const { sculpt, joints } = scene
  if (!sculpt.posing) return sculpt
  if (preview?.source === sculpt && preview.items === scene.items) return preview.skin
  const parents = new Map(joints.map((joint, i) => [joint.child, { ...joint, angles: sculpt.pose[i] }]))
  const transforms = new Map()
  function transform(id) {
    if (transforms.has(id)) return transforms.get(id)
    const joint = parents.get(id)
    if (!joint) return null
    const parent = transform(joint.parent)
    let fn = parent
    if (joint.angles.some(Boolean)) {
      const rotate = rotation(joint.angles),
        [x, y, z] = joint.pivot
      fn = (p) => {
        const q = rotate([p[0] - x, p[1] - y, p[2] - z])
        q[0] += x
        q[1] += y
        q[2] += z
        return parent ? parent(q) : q
      }
    }
    transforms.set(id, fn)
    return fn
  }
  for (const item of scene.items) transform(item.id)
  const pivots = joints.map((joint) => transforms.get(joint.parent)?.(joint.pivot) ?? joint.pivot)
  const skin = { ...sculpt, pivots, mask: undefined }
  if (sculpt.pose.some((angles) => angles.some(Boolean))) {
    const links = weights(scene)
    function move(p, i) {
      const [a, b, w] = links[i]
      const left = transforms.get(a),
        right = transforms.get(b)
      const q = left ? left(p) : p
      if (!w || left === right) return q
      const other = right ? right(p) : p
      return q.map((n, k) => n + (other[k] - n) * w)
    }
    let mesh
    try {
      mesh = reproject(scene, transforms, move)
    } catch (error) {
      // Very wide poses can exceed the sampling budget. Retain the
      // original skin and apply joint weights directly in that case.
      if (!(error instanceof ClayError)) throw error
      skin.poseWarning = error.message
    }
    if (mesh) {
      skin.vertices = mesh.vertices
      skin.faces = mesh.faces
    } else skin.vertices = sculpt.vertices.map(move)
  }
  preview = { source: sculpt, items: scene.items, skin }
  return skin
}
