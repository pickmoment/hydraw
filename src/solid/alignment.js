import { projectionScale, projector } from './project.js'
import { projectedVertices } from './surface.js'

const axes = [
  ['left', 'right', 'top', 'bottom'],
  ['top', 'bottom', 'left', 'right'],
]

function targets(bounds, moving) {
  return Object.entries(bounds)
    .filter(
      ([id, b]) => !moving.has(id) && b.right >= 0 && b.left <= 600 && b.bottom >= 0 && b.top <= 500,
    )
    .map(([, b]) => b)
}

// Match centers to centers, and either edge to either edge. For equal
// distances prefer a center line, then extend it across all aligned objects.
function nearest(low, high, boxes, axis, tolerance) {
  const [min, max, start, end] = axes[axis]
  let best
  function consider(from, at, anchor) {
    const distance = Math.abs(from - at)
    if (distance > tolerance || (best && distance >= best.distance - 1e-6)) return
    best = { at, anchor, distance }
  }
  for (const b of boxes) consider((low + high) / 2, (b[min] + b[max]) / 2, 'center')
  for (const b of boxes) {
    for (const at of [b[min], b[max]]) {
      consider(low, at, 'min')
      consider(high, at, 'max')
    }
  }
  if (!best) return
  const aligned = boxes.filter((b) =>
    best.anchor === 'center'
      ? Math.abs((b[min] + b[max]) / 2 - best.at) < 0.01
      : Math.min(Math.abs(b[min] - best.at), Math.abs(b[max] - best.at)) < 0.01,
  )
  return {
    ...best,
    start: Math.min(...aligned.map((b) => b[start])),
    end: Math.max(...aligned.map((b) => b[end])),
  }
}

export function solidGuides(bounds, moving, px) {
  const boxes = targets(bounds, moving)
  const selection = [...moving].map((id) => bounds[id]).filter(Boolean)
  if (!selection.length || !boxes.length) return ''
  return axes
    .map(([min, max, start, end], axis) => {
      const low = Math.min(...selection.map((b) => b[min]))
      const high = Math.max(...selection.map((b) => b[max]))
      const match = nearest(low, high, boxes, axis, 4 * px)
      if (!match) return ''
      const a = Math.min(match.start, ...selection.map((b) => b[start]))
      const b = Math.max(match.end, ...selection.map((b) => b[end]))
      const point = (v, offset = 0) => (axis ? `${v} ${match.at + offset}` : `${match.at + offset} ${v}`)
      const center = match.anchor === 'center'
      const line = `M${point(a - 7 * px)}L${point(b + 7 * px)}`
      const marks = [a, b]
        .map((v) =>
          center
            ? `<circle transform="translate(${point(v)})" r="${2.6 * px}" fill="white"/>`
            : `<path d="M${point(v, -4 * px)}L${point(v, 4 * px)}"/>`,
        )
        .join('')
      return `<g data-solid-guide="${axis ? 'y' : 'x'}" data-anchor="${center ? 'center' : 'edge'}"
      pointer-events="none" fill="none" stroke="#cb226e" stroke-width="${1.5 * px}">
      <path d="${line}" stroke="white" stroke-width="${3 * px}" opacity=".85"/>
      <path d="${line}" ${center ? `stroke-dasharray="${5 * px} ${3 * px}"` : ''}/>${marks}</g>`
    })
    .join('')
}

// Camera-plane translation preserves each vertex's depth. Cache its screen
// travel per unit of pointer motion once, even for a multi-depth assembly.
export function createSolidSnap(scene, bounds, moving, depth) {
  const boxes = targets(bounds, moving)
  if (!boxes.length) return (dx, dy) => [dx, dy]
  const project = projector(scene.view)
  const reference = projectionScale(scene.view, depth)
  const points = []
  for (const item of scene.items) {
    if (!moving.has(item.id)) continue
    for (const [x, y, z] of projectedVertices(item, project))
      points.push([x, y, projectionScale(scene.view, z) / reference])
  }
  function adjust(delta, axis, px) {
    let shift = delta,
      match
    // Extremal vertices can change as a rounded object moves in perspective.
    // Re-evaluate the two supporting vertices after each small correction.
    for (let step = 0; step < 5; step++) {
      let low = Infinity,
        high = -Infinity,
        loRate,
        hiRate
      for (const p of points) {
        const value = p[axis] + shift * p[2]
        if (value < low) {
          low = value
          loRate = p[2]
        }
        if (value > high) {
          high = value
          hiRate = p[2]
        }
      }
      match ??= nearest(low, high, boxes, axis, 5 * px)
      if (!match) return delta
      const [value, rate] =
        match.anchor === 'center'
          ? [(low + high) / 2, (loRate + hiRate) / 2]
          : match.anchor === 'min'
            ? [low, loRate]
            : [high, hiRate]
      if (Math.abs(value - match.at) < 0.001) return shift
      shift += (match.at - value) / rate
      if (Math.abs(shift - delta) > 10 * px) return delta
    }
    return delta
  }
  return (dx, dy, px) => [adjust(dx, 0, px), adjust(dy, 1, px)]
}
