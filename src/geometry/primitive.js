import { ellipse, xy } from './common.js'

// Emit ordinary editable paths in document coordinates, with no brush
// metadata. A single click and the hover preview use the same radii.
export function primitivePath(kind, { x, y }, rx, ry, sides) {
  if (kind === 'rect')
    return (
      'M' +
      [xy(x - rx, y - ry), xy(x + rx, y - ry), xy(x + rx, y + ry), xy(x - rx, y + ry)].join('L') +
      'Z'
    )
  if (kind === 'circle') return ellipse(x, y, rx, ry)
  const count = kind === 'star' ? 2 * sides : sides
  return (
    'M' +
    Array.from({ length: count }, (_, j) => {
      const angle = (2 * Math.PI * j) / count
      const scale = kind === 'star' && j % 2 ? 0.46 : 1
      return xy(x + rx * scale * Math.sin(angle), y - ry * scale * Math.cos(angle))
    }).join('L') +
    'Z'
  )
}
