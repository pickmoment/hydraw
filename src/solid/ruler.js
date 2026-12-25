import { placement } from '../shared/dimensions.js'
import { vanishingPoints } from './project.js'

export function solidRuler(view, size, doc) {
  const { x, y, scale } = placement(size, doc)
  const points = vanishingPoints(view)
  // A head-on view tilted up or down has a vertical pair of vanishing
  // points. Its remaining parallel direction is horizontal.
  const vertical = points.length === 2 && Math.abs(points[0].x - points[1].x) < 1e-6
  return points.map((p) => ({
    x: (x + p.x * scale) / doc.width,
    y: (y + p.y * scale) / doc.height,
    ...(vertical && { vertical: true }),
  }))
}
