import { xy } from './common.js'

export function appendSegments(nodes, closed, format = xy) {
  let d = ''
  for (let i = 1; i < nodes.length + Number(closed); ++i) {
    const a = nodes[i - 1],
      b = nodes[i % nodes.length]
    const ax = a.outX ?? a.x,
      ay = a.outY ?? a.y,
      bx = b.inX ?? b.x,
      by = b.inY ?? b.y
    if (ax === a.x && ay === a.y && bx === b.x && by === b.y) {
      if (i < nodes.length) d += 'L' + format(b.x, b.y)
    } else {
      d += 'C' + format(ax, ay) + ' ' + format(bx, by) + ' ' + format(b.x, b.y)
    }
  }
  return d
}

export function nodesPath(contours, format = xy) {
  return contours
    .map(({ nodes, closed }) =>
      nodes.length
        ? 'M' +
          format(nodes[0].x, nodes[0].y) +
          appendSegments(nodes, !!closed, format) +
          (closed ? 'Z' : '')
        : '',
    )
    .join('')
}
