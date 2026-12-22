import paper from 'paper'
import { clamp, length, pos, unit, xy } from './common.js'

export function appendSegments(nodes, closed) {
  let d = ''
  for (let i = 1; i < nodes.length + Number(closed); ++i) {
    const a = nodes[i - 1],
      b = nodes[i % nodes.length]
    const ax = a.outX ?? a.x,
      ay = a.outY ?? a.y,
      bx = b.inX ?? b.x,
      by = b.inY ?? b.y
    if (ax === a.x && ay === a.y && bx === b.x && by === b.y) {
      if (i < nodes.length) d += 'L' + pos(b)
    } else {
      d += 'C' + xy(ax, ay) + ' ' + xy(bx, by) + ' ' + pos(b)
    }
  }
  return d
}

export function nodesPath(contours) {
  return contours
    .map(({ nodes, closed }) =>
      nodes.length ? 'M' + pos(nodes[0]) + appendSegments(nodes, !!closed) + (closed ? 'Z' : '') : '',
    )
    .join('')
}

// Fit a cubic between two chosen samples. Fix the endpoint tangents and
// solve the two handle lengths by least squares, using arc-length weights.
function fitSpan(points, i, j) {
  const a = points[i],
    b = points[j],
    span = b.at - a.at
  const v = a.out,
    w = b.in
  let aa = 0,
    bb = 0,
    ab = 0,
    ax = 0,
    bx = 0
  const samples = []
  for (let k = i + 1; k < j; ++k) {
    const p = points[k],
      t = (p.at - a.at) / span,
      s = 1 - t
    const f = 3 * t * s * s,
      g = 3 * t * t * s
    const x = p.x - a.x * (s * s * s + f) - b.x * (t * t * t + g)
    const y = p.y - a.y * (s * s * s + f) - b.y * (t * t * t + g)
    const weight = points[k + 1].at - points[k - 1].at
    aa += f * f * weight
    bb += g * g * weight
    ab += f * g * (v.x * w.x + v.y * w.y) * weight
    ax += f * (v.x * x + v.y * y) * weight
    bx += g * (w.x * x + w.y * y) * weight
    samples.push({ x, y, f, g, k })
  }
  const det = aa * bb - ab * ab
  const u = det > 1e-10 ? clamp((ax * bb - bx * ab) / det, 0, span * 0.8) : span / 3
  const z = det > 1e-10 ? clamp((bx * aa - ax * ab) / det, 0, span * 0.8) : span / 3
  let error = -1,
    split = -1
  for (const { x, y, f, g, k } of samples) {
    const e = (x - f * u * v.x - g * z * w.x) ** 2 + (y - f * u * v.y - g * z * w.y) ** 2
    if (e > error) {
      error = e
      split = k
    }
  }
  return {
    i,
    j,
    error,
    split,
    outX: a.x + u * v.x,
    outY: a.y + u * v.y,
    inX: b.x + z * w.x,
    inY: b.y + z * w.y,
  }
}

function fitContour(path) {
  const size = Math.max(path.bounds.width, path.bounds.height)
  const copy = path.clone({ insert: false })
  copy.flatten(size / 2000)
  const p = []
  for (const { point } of copy.segments) {
    if (!p.length || length(point, p.at(-1)) > 1e-6) p.push({ x: point.x, y: point.y })
  }
  if (path.closed && p.length > 1 && length(p[0], p.at(-1)) < 1e-6) p.pop()
  if (p.length < 4) return null
  p.forEach((point, i) => {
    const prev = p.at(i - 1),
      next = p[(i + 1) % p.length]
    const a = unit(point, prev),
      b = unit(point, next)
    const corner = (!path.closed && (!i || i === p.length - 1)) || a.x * b.x + a.y * b.y > -0.83
    point.in = corner ? a : unit(b, a)
    point.out = corner ? b : unit(a, b)
    point.at = i ? prev.at + length(point, prev) : 0
  })
  if (path.closed) p.push({ ...p[0], at: p.at(-1).at + length(p.at(-1), p[0]) })
  const spans = [fitSpan(p, 0, p.length - 1)]
  while (spans.length < (path.closed ? 8 : 7)) {
    const worst = spans.reduce((a, b) => (a.error > b.error ? a : b))
    if (worst.split < 0 || (spans.length >= 4 && worst.error < (size / 500) ** 2)) break
    const { i, j, split } = worst
    spans.splice(spans.indexOf(worst), 1, fitSpan(p, i, split), fitSpan(p, split, j))
  }
  const nodes = spans.map(({ i, outX, outY }, k) => {
    const { x, y } = p[i],
      prev = spans.at(k - 1)
    const end = !path.closed && !k
    return { x, y, outX, outY, inX: end ? x : prev.inX, inY: end ? y : prev.inY }
  })
  if (!path.closed) {
    const { x, y } = p.at(-1),
      { inX, inY } = spans.at(-1)
    nodes.push({ x, y, inX, inY, outX: x, outY: y })
  }
  return nodes
}

export function editablePath(d, pro = false) {
  if (!d) return []
  if (!paper.project) paper.setup([1200, 900])
  const compound = new paper.CompoundPath({ pathData: d, insert: false })
  return compound.children.map((path) => {
    if (!pro && path.segments.length > 8 && path.length) {
      const nodes = fitContour(path)
      if (nodes) return { closed: path.closed, nodes }
    }
    while (!pro && path.segments.length < 4 && path.curves.length) {
      const longest = path.curves.reduce((a, b) => (a.length > b.length ? a : b))
      if (!longest.divideAtTime(0.5)) break
    }
    return {
      closed: path.closed,
      nodes: path.segments.map(({ point, handleIn, handleOut }) => ({
        x: point.x,
        y: point.y,
        inX: point.x + handleIn.x,
        inY: point.y + handleIn.y,
        outX: point.x + handleOut.x,
        outY: point.y + handleOut.y,
      })),
    }
  })
}
