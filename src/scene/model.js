import paper from 'paper'
import { strokePath, blobPath } from '../geometry/index.js'
import { defaultSize, placement, sameSize, validSize } from '../shared/dimensions.js'

export const ink = '#29303B',
  id = () => crypto.randomUUID()
paper.setup([defaultSize.width, defaultSize.height])
export const layer = (name, role = 'custom', items = []) => ({
  id: id(),
  name,
  role,
  items,
  opacity: 1,
  visible: true,
  locked: false,
  blend: 'normal',
})
export const baseStyle = {
  preset: 'paper',
  grain: 0.24,
  depth: 0.32,
  angle: 135,
  shade: 0,
  softness: 0.45,
  offset: 0.44,
  highlight: 0,
  cel: false,
}
export function project(t, size = defaultSize) {
  const layers = [
    layer('밑그림', 'base'),
    ...(t?.layers || []).map((l) =>
      layer(
        l.name,
        'art',
        l.items.map((i) => ({ ...i, id: id() })),
      ),
    ),
    layer('면 채색', 'fill'),
    layer('선화', 'ink'),
  ]
  const doc = {
    ...defaultSize,
    docId: id(),
    name: t?.name || '제목 없는 그림',
    layers,
    palette: [
      ...(t?.palette || ['#ffffff', '#afe475', '#4dc6a1', '#73c7f4', '#ffce48', '#ff929d']),
      ink,
    ],
    bg: t?.palette[0] || '#ffffff',
    style: { ...baseStyle },
  }
  return resizeProject(doc, size)
}

export function resizeProject(doc, size, mode = 'fit') {
  if (!validSize(size)) throw RangeError('그림 크기를 확인해 주세요.')
  if (sameSize(doc, size)) return doc
  const { x, y, scale } = placement(doc, size, mode)
  const transform = new DOMMatrix().translate(x, y).scale(scale)
  for (const layer of doc.layers) {
    for (const i of layer.items) {
      // Untransformed blobs must remain available for adding and cutting balls.
      if (i.balls && !i.m) {
        i.balls = i.balls.map((b) => ({
          ...b,
          x: x + b.x * scale,
          y: y + b.y * scale,
          r: b.r * scale,
          ...(b.ry == null ? {} : { ry: b.ry * scale }),
        }))
        refresh(i)
      } else i.m = values(transform.multiply(matrix(i)))
    }
  }
  doc.width = size.width
  doc.height = size.height
  return doc
}
export const matrix = (i) => new DOMMatrix(i?.m || [1, 0, 0, 1, 0, 0])
export const values = (m) => [m.a, m.b, m.c, m.d, m.e, m.f]
export const local = (i, p) => matrix(i).inverse().transformPoint(p)
export function refresh(i) {
  if (i.balls) i.d = blobPath(i.balls, i.blend, i.roundness)
  else if (i.points) i.d = strokePath(i.points, i.size, i.smoothing, i.tip)
}
