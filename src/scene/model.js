import paper from 'paper'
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

// Keep a clipping chain attached to its original base.
export function layerInsertIndex(layers, active) {
  let index = layers.indexOf(active) + 1
  while (layers[index]?.clip) index++
  return index
}

export function insertLayer(doc, active) {
  const { layers } = doc
  let number = layers.length + 1
  while (layers.some((l) => l.name === '레이어 ' + number)) number++
  const next = layer('레이어 ' + number)
  layers.splice(layerInsertIndex(layers, active), 0, next)
  return next
}

export function project(t, size = defaultSize) {
  const layers = (t?.layers ?? []).map((l) =>
    layer(
      l.name,
      'art',
      l.items.map((i) => ({ ...i, id: id() })),
    ),
  )
  if (!layers.length) layers.push(layer('레이어 1'))
  if (t?.dividers) layers[0].dividers = [...t.dividers]
  const doc = {
    ...defaultSize,
    ...(t?.dividers && { sketchId: t.id }),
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
  for (const layer of doc.layers) {
    if (layer.dividers) layer.dividers = layer.dividers.map((d) => transformDivider(d, transform))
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

export function placeDividers(paths, size, ratio, source = defaultSize) {
  const scale = placement(source, size).scale * ratio
  const transform = new DOMMatrix()
    .translate((size.width - source.width * scale) / 2, (size.height - source.height * scale) / 2)
    .scale(scale)
  return transform.isIdentity ? paths : paths.map((d) => transformDivider(d, transform))
}

export function transformDivider(d, transform) {
  const path = new paper.Path({ pathData: d, insert: false })
  path.transform(new paper.Matrix(...values(transform)))
  return path.pathData
}
