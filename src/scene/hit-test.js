import paper from 'paper'
import { local } from './model.js'
import { bitmap, path, colored } from './canvas.js'

// Path queries use coordinates directly and never read the backing pixels.
let scratch
export function hit(doc, p, only, includeLocked = false, margin = 4) {
  scratch ??= bitmap(1, { width: 1, height: 1 }).getContext('2d')
  for (let index = doc.layers.length - 1; index >= 0; index--) {
    const l = doc.layers[index]
    if (!l.visible || (!includeLocked && l.locked) || l.opacity === 0 || (only && only !== l.id))
      continue
    if (l.clip && (!index || !hit(doc, p, doc.layers[index - 1].id, true, 0))) continue
    for (const i of [...l.items].reverse()) {
      const q = local(i, p),
        shape = path(i.d)
      if (i.erase && scratch.isPointInPath(shape, q.x, q.y)) break
      scratch.lineWidth = (i.width || 0) + 2 * margin
      if (
        (colored(i.fill) && scratch.isPointInPath(shape, q.x, q.y, i.rule || 'nonzero')) ||
        (colored(i.stroke) && scratch.isPointInStroke(shape, q.x, q.y))
      )
        return { l, i }
    }
  }
}
export function bounds(i) {
  const p = new paper.CompoundPath({ pathData: i.d, insert: false })
  const { x, y, width, height } = p.bounds
  return { x, y, w: Math.max(width, 1), h: Math.max(height, 1) }
}
