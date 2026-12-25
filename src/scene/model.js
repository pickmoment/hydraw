import paper from 'paper'
import { figureIndices, replaceFigure } from './figures.js'
export { refresh } from './source.js'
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
    ...(t?.dividers && { sketchId: t.id, dividers: [...t.dividers] }),
    docId: id(),
    name: t?.name || '제목 없는 그림',
    layers,
    palette: [
      ...(t?.palette || ['#ffffff', '#afe475', '#4dc6a1', '#73c7f4', '#ffce48', '#ff929d']),
      ink,
    ],
    bg: t?.palette?.[0] || '#ffffff',
  }
  return resizeProject(doc, size)
}

export function resizeProject(doc, size, mode = 'fit') {
  if (!validSize(size)) throw RangeError('그림 크기를 확인해 주세요.')
  if (sameSize(doc, size)) return doc
  const { x, y, scale } = placement(doc, size, mode)
  const transform = new DOMMatrix().translate(x, y).scale(scale)
  if (doc.dividers) doc.dividers = doc.dividers.map((d) => transformDivider(d, transform))
  if (doc.figures) doc.figures = transformFigures(doc.figures, transform)
  for (const layer of doc.layers) {
    for (const i of layer.items) {
      i.m = values(transform.multiply(matrix(i)))
    }
  }
  doc.width = size.width
  doc.height = size.height
  return doc
}
export const matrix = (i) => new DOMMatrix(i?.m || [1, 0, 0, 1, 0, 0])
export const values = (m) => [m.a, m.b, m.c, m.d, m.e, m.f]
export const local = (i, p) => matrix(i).inverse().transformPoint(p)

export function transformFigures(figures, transform, indices) {
  return figures.map((f) =>
    !indices || indices.has(f.start) ? { ...f, m: values(transform.multiply(matrix(f))) } : f,
  )
}

export function placeFigure(doc, previous, pose, paths) {
  const scale = Math.min(doc.width / 520, doc.height / 600)
  const placement = previous
    ? matrix(previous)
    : new DOMMatrix()
        .translate(doc.width / 2, doc.height / 2)
        .scale(scale)
        .translate(-260, -300)
  const figure = replaceFigure(
    doc,
    previous,
    { ...pose, m: values(placement) },
    paths.map((d) => transformDivider(d, placement)),
  )
  return figureIndices(figure)
}

export function placeDividers(paths, size, ratio) {
  const scale = placement(defaultSize, size).scale * ratio
  const transform = new DOMMatrix()
    .translate(
      (size.width - defaultSize.width * scale) / 2,
      (size.height - defaultSize.height * scale) / 2,
    )
    .scale(scale)
  return transform.isIdentity ? paths : paths.map((d) => transformDivider(d, transform))
}

export function transformDivider(d, transform) {
  const path = new paper.Path({ pathData: d, insert: false })
  path.transform(new paper.Matrix(...values(transform)))
  return path.pathData
}
