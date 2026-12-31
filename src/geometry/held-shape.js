import paper from 'paper'
import { ellipse, length, pos, reducePoints } from './common.js'
import { nodesPath } from './path-data.js'
import { rulerPaths } from './ruler-forms.js'

const polygon = (nodes) => nodesPath([{ nodes, closed: true }])
const point = (p) => new paper.Point(p.x, p.y)
const average = (points) =>
  points.reduce((sum, p) => sum.add(p), new paper.Point()).divide(points.length)

// The centre of a circular arc must be on the perpendicular bisector of
// the chord. Fit its distance along that line while keeping both tips fixed.
function arc(points, size, travel) {
  if (points.length < 6 || travel > 2.4 * size) return
  const a = point(points[0]),
    b = point(points.at(-1))
  const mid = a.add(b).divide(2)
  const normal = b.subtract(a).normalize().rotate(90)
  const half = a.getDistance(mid)
  let sum = 0,
    weight = 0
  for (const p of points) {
    const v = point(p).subtract(mid)
    const y = normal.dot(v)
    sum += y * (v.dot(v) - half * half)
    weight += 2 * y * y
  }
  if (!weight) return
  const offset = sum / weight
  const center = mid.add(normal.multiply(offset))
  const radius = Math.hypot(offset, half)
  let previous = a.subtract(center),
    sweep = 0,
    variation = 0,
    error = 0
  for (const p of points) {
    const v = point(p).subtract(center)
    const delta = previous.getDirectedAngle(v)
    const dev = Math.abs(v.length - radius) / size
    if (dev > 0.065 || Math.abs(delta) > 75) return
    error += dev * dev
    variation += Math.abs(delta)
    sweep += delta
    previous = v
  }
  if (Math.abs(sweep) < 30 || variation > Math.abs(sweep) * 1.18 || error > points.length * 0.03 ** 2)
    return
  const through = a.rotate(sweep / 2, center)
  return new paper.Path.Arc({ from: a, through, to: b, insert: false }).pathData
}

// Align opposite sides, retaining the angle of a tilted rectangle.
function rectangle([a, b, c, d]) {
  const center = average([a, b, c, d])
  const u = b.subtract(a).add(c.subtract(d)).divide(4)
  const v = d.subtract(a).add(c.subtract(b)).divide(4)
  const turn = u.getDirectedAngle(v) > 0 ? 90 : -90
  const axis = u.add(v.rotate(-turn))
  const nearest = Math.round(axis.angle / 90) * 90
  const angle = Math.abs(axis.angle - nearest) < 4 ? nearest : axis.angle
  const x = u.rotate(angle - u.angle)
  const y = x.normalize(v.length).rotate(turn)
  const fit = [
    center.subtract(x).subtract(y),
    center.add(x).subtract(y),
    center.add(x).add(y),
    center.subtract(x).add(y),
  ]
  if ([a, b, c, d].every((p, i) => p.getDistance(fit[i]) < Math.min(u.length, v.length) * 0.32))
    return polygon(fit)
}

// Undo the expected rotation of each successive vertex, then average the
// rays to estimate orientation and size independently of the starting tip.
function regular(vertices, step = 1) {
  const center = average(vertices)
  const rays = vertices.map((p) => p.subtract(center))
  const angle = (Math.sign(rays[0].cross(rays[1])) * step * 360) / rays.length
  const base = average(rays.map((p, i) => p.rotate(-angle * i)))
  if (!base.length || !angle) return
  const fit = rays.map((_, i) => base.rotate(angle * i).add(center))
  if (vertices.some((p, i) => p.getDistance(fit[i]) > base.length * 0.2)) return
  return { fit, center, base }
}

function star(vertices) {
  const crossed = vertices.length === 5
  if (!crossed && (vertices.length < 8 || vertices.length % 2)) return
  const even = vertices.filter((_, i) => !(i % 2))
  const odd = vertices.filter((_, i) => i % 2)
  const center = average(vertices)
  const radius = (pts) => pts.reduce((sum, p) => sum + p.getDistance(center), 0) / pts.length
  const [outer, inner] = radius(even) > radius(odd) ? [even, odd] : [odd, even]
  const tips = crossed ? regular(vertices, 2) : regular(outer)
  if (!tips) return
  const ratio = crossed ? 0.382 : radius(inner) / tips.base.length
  if (ratio < 0.2 || ratio > 0.73) return
  const result = []
  for (let i = 0; i < tips.fit.length; i++) {
    const angle = (i * 360) / tips.fit.length
    const valley = tips.center.add(tips.base.multiply(ratio).rotate(angle + 180 / tips.fit.length))
    if (!crossed && !inner.some((p) => p.getDistance(valley) < tips.base.length * 0.21)) return
    result.push(tips.center.add(tips.base.rotate(angle)), valley)
  }
  return polygon(result)
}

function heart(points, center, w, h) {
  // Require two lobes, a central notch and a single tapered bottom before
  // comparing the stroke to the same outline used by the shape ruler.
  const sample = reducePoints(points, Math.min(w, h) * 0.015)
  const top = sample.filter((p) => p.y < center.y - h * 0.16)
  const notch = top.filter((p) => Math.abs(p.x - center.x) < w * 0.12)
  if (
    !notch.length ||
    ![-1, 1].every((sign) =>
      top.some((p) => sign * (p.x - center.x) > w * 0.12 && p.y < center.y - h * 0.39),
    )
  )
    return
  const depth = 0.5 + (Math.max(...notch.map((p) => p.y)) - center.y) / h
  if (
    depth < 0.085 ||
    sample.some((p) => p.y > center.y + h * 0.4 && Math.abs(p.x - center.x) > w * 0.19)
  )
    return
  const [shape] = rulerPaths({ form: 'heart', w, h, notch: depth * 100 })
  shape.position = center
  if (
    sample.every((p) => shape.getNearestPoint(point(p)).getDistance(point(p)) < Math.min(w, h) * 0.115)
  )
    return shape.pathData
}

function corners(points, center, size) {
  // Start simplification at an extremity so a stroke started in the
  // middle of an edge doesn't add a spurious corner at the closing seam.
  const start = points.reduce(
    (best, p, i) => (length(p, center) > length(points[best], center) ? i : best),
    0,
  )
  const loop = points.slice(start).concat(points.slice(0, start + 1))
  const tolerance = size * 0.032
  const simple = reducePoints(loop, tolerance)
  // The initial split of a closed loop may be halfway along the opposite edge.
  for (let i = simple.length - 2; i > 0; i--) {
    if (reducePoints(simple.slice(i - 1, i + 2), tolerance).length === 2) simple.splice(i, 1)
  }
  const vertices = simple.slice(0, -1).map(point)
  const n = vertices.length
  if (n < 3 || n > 16) return
  if (n >= 5) {
    const d = star(vertices)
    if (d) return d
  }
  if (n > 8) return
  const edges = vertices.map((p, i) => vertices[(i + 1) % n].subtract(p))
  const turns = edges.map((edge, i) => edge.getDirectedAngle(edges[(i + 1) % n]))
  if (
    edges.some((e) => e.length < size * 0.1) ||
    turns.some((t) => t * Math.sign(turns[0]) < 20) ||
    Math.abs(turns.reduce((a, b) => a + b, 0)) > 361
  )
    return
  // A round loop also simplifies to an octagon. Check how closely each
  // side follows its chord before accepting it as an actual straight edge.
  let index = 0,
    bowed = 0
  for (let i = 0; i < n; i++) {
    const edge = edges[i]
    let deviation = 0
    while (loop[++index] !== simple[i + 1]) {
      const v = point(loop[index]).subtract(vertices[i])
      deviation = Math.max(deviation, Math.abs(edge.cross(v)) / edge.length)
    }
    if (deviation > Math.min(size * 0.021, edge.length * 0.07)) bowed++
  }
  if (bowed > n / 2) return
  if (n === 4) return rectangle(vertices) ?? polygon(vertices)
  return polygon(n >= 5 ? (regular(vertices)?.fit ?? vertices) : vertices)
}

export function heldShape(points, scale) {
  if (points.length < 2) return
  const a = points[0],
    b = points.at(-1)
  let left = a.x,
    right = a.x,
    top = a.y,
    bottom = a.y,
    travel = 0
  for (const [i, p] of points.entries()) {
    left = Math.min(left, p.x)
    right = Math.max(right, p.x)
    top = Math.min(top, p.y)
    bottom = Math.max(bottom, p.y)
    if (i) travel += length(points[i - 1], p)
  }
  const w = right - left,
    h = bottom - top,
    size = Math.hypot(w, h)
  const gap = length(a, b)
  if (size * scale < 24) return
  if (
    gap > size * 0.85 &&
    travel < gap * 1.15 &&
    reducePoints(points, Math.max(3 / scale, size * 0.065)).length === 2
  )
    return 'M' + pos(a) + 'L' + pos(b)
  if (gap > size * 0.19) return arc(points, size, travel)
  if (
    points.length < 4 ||
    Math.min(w, h) * scale < 12 ||
    travel < 1.15 * (w + h) ||
    travel > 3.15 * (w + h)
  )
    return
  const center = new paper.Point((left + right) / 2, (top + bottom) / 2)
  // Preserve smooth ellipses even when simplifying their long sides
  // produces a convincing polygon. Sparse vertex-only strokes need corners.
  let deviation = 0
  for (const p of points) {
    const radius = Math.hypot(((p.x - center.x) * 2) / w, ((p.y - center.y) * 2) / h)
    deviation = Math.max(deviation, Math.abs(radius - 1))
  }
  if (points.length < 12 || deviation > 0.05) {
    const d = heart(points, center, w, h) ?? corners(points, center, size)
    if (d) return d
  }
  if (travel < 1.35 * (w + h) || travel > 2.6 * (w + h) || deviation >= 0.22) return
  if (Math.abs(w - h) < 0.09 * Math.max(w, h))
    return ellipse(center.x, center.y, (w + h) / 4, (w + h) / 4)
  return ellipse(center.x, center.y, w / 2, h / 2)
}
