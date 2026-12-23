import { blobPath } from '../geometry/blob.js'
import { local } from '../scene/model.js'
import { bitmap, path } from '../scene/canvas.js'

// A subtractive stamp is still editable in the empty region it creates.
export function ballPath(item, b) {
  return blobPath([{ ...b, subtract: false }], item.blend, item.roundness)
}

let probe
export function pickBall(item, p) {
  const q = local(item, p)
  let picked,
    best = Infinity
  for (const [j, b] of item.balls.entries()) {
    const distance = Math.hypot(q.x - b.x, q.y - b.y)
    if (distance > best || distance > Math.hypot(b.r, b.ry ?? b.r)) continue
    probe ??= bitmap(1, { width: 1, height: 1 }).getContext('2d')
    if (!probe.isPointInPath(path(ballPath(item, b)), q.x, q.y)) continue
    best = distance
    picked = { t: 'ball', j }
  }
  return picked
}

export function ballAxes(b) {
  const angle = ((b.angle || 0) * Math.PI) / 180
  const x = Math.cos(angle),
    y = Math.sin(angle)
  return { horizontal: { x, y }, vertical: { x: -y, y: x } }
}
