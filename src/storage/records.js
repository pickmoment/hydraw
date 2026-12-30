import { penStyleFields } from '../geometry/pen-style.js'

// Keep the portable outline alongside editable sources. Omit runtime caches.
const documentFields = ['docId', 'name', 'width', 'height', 'bg', 'sketchId', 'look', 'lookStrength']
const boardFields = ['kind', 'strength', 'scale', 'angle', 'shadow']
const layerFields = ['id', 'name', 'role', 'opacity', 'visible', 'locked', 'blend', 'clip']
const itemFields = [
  'id',
  'd',
  'stroke',
  'width',
  'rule',
  'size',
  'smoothing',
  'tip',
  'spine',
  'penMode',
  'opacity',
  'texture',
  'textureKind',
  'raster',
  'wash',
  'relief',
  'light',
  'rasterWidth',
  'rasterHeight',
  'workOnly',
  'bucket',
]
const gradientFields = ['type', 'angle', 'end', 'startAlpha', 'endAlpha', 'x1', 'y1', 'x2', 'y2']
const itemLists = ['contourFills', 'cuts', 'm', 'groups']
const cutFields = ['fade', 'remaining']
const pointFields = ['x', 'y', 'p', 'tiltX', 'tiltY', 't']
const textFields = [
  'value',
  'fontId',
  'size',
  'weight',
  'spacing',
  'lineHeight',
  'align',
  'boxWidth',
  'width',
  'height',
]
const coatFields = [
  'fill',
  'medium',
  'strength',
  'character',
  'grainScale',
  'grainAngle',
  'look',
  'lookStrength',
  'offset',
  'fade',
  'edgeAlpha',
  'coatOpacity',
]
const patchFields = ['d', 'stroke']
const touchFields = ['strength', 'width', 'clip']
const touchPointFields = ['x', 'y']
const touchRecord = (t) => ({
  ...fields(t, touchFields),
  points: t.points.map((p) => fields(p, touchPointFields)),
})

function fields(record, keys) {
  const result = {}
  for (const key of keys) if (record[key] !== undefined) result[key] = record[key]
  return result
}

function coatRecord(coat) {
  const record = fields(coat, coatFields)
  if (coat.touches) record.touches = coat.touches.map(touchRecord)
  if (coat.gradient) record.gradient = fields(coat.gradient, gradientFields)
  return record
}

function faceRecord(face) {
  const record = coatRecord(face)
  if (face.underpaint) record.underpaint = face.underpaint.map(coatRecord)
  return record
}

export function itemRecord(item, prior) {
  const record = { ...fields(item, itemFields), ...faceRecord(item) }
  for (const key of itemLists) {
    const value = item[key]
    if (value !== undefined) record[key] = value?.slice() ?? value
  }
  if (item.cutEdges) record.cutEdges = item.cutEdges.map((edge) => fields(edge, cutFields))
  if (item.points)
    record.points = samePoints(item.points, prior?.points)
      ? prior.points
      : item.points.map((point) => fields(point, pointFields))
  if (item.penStyle) record.penStyle = fields(item.penStyle, penStyleFields)
  if (item.text) record.text = { ...fields(item.text, textFields), ends: item.text.ends.slice() }
  if (item.patches)
    record.patches = item.patches.map((patch) => ({
      ...fields(patch, patchFields),
      ...faceRecord(patch),
    }))
  return record
}

const equal = (a, b) => a === b
const sameFields = (a, b, keys) => a === b || (!!a && !!b && keys.every((key) => equal(a[key], b[key])))
const sameList = (a, b, compare = equal) =>
  a === b || (!!a && !!b && a.length === b.length && a.every((value, i) => compare(value, b[i])))

// Match pointFields with direct property reads because every save checks prior pen samples.
const samePoint = (a, b) =>
  a === b ||
  (!!a &&
    !!b &&
    a.x === b.x &&
    a.y === b.y &&
    a.p === b.p &&
    a.tiltX === b.tiltX &&
    a.tiltY === b.tiltY &&
    a.t === b.t)

const samePoints = (a, b) => sameList(a, b, samePoint)

const sameTouches = (a, b) =>
  sameList(
    a.touches,
    b.touches,
    (x, y) =>
      sameFields(x, y, touchFields) &&
      sameList(x.points, y.points, (p, q) => sameFields(p, q, touchPointFields)),
  )

const sameCoat = (a, b) =>
  sameFields(a, b, coatFields) && sameTouches(a, b) && sameFields(a.gradient, b.gradient, gradientFields)
const sameFace = (a, b) => sameCoat(a, b) && sameList(a.underpaint, b.underpaint, sameCoat)

// Compare the stored fields in place so pen samples are copied only when edited.
export function sameItem(a, b) {
  return (
    sameFields(a, b, itemFields) &&
    sameFace(a, b) &&
    sameFields(a.penStyle, b.penStyle, penStyleFields) &&
    itemLists.every((key) => sameList(a[key], b[key])) &&
    sameList(a.cutEdges, b.cutEdges, (x, y) => sameFields(x, y, cutFields)) &&
    samePoints(a.points, b.points) &&
    sameList(a.patches, b.patches, (x, y) => sameFields(x, y, patchFields) && sameFace(x, y)) &&
    sameFields(a.text, b.text, textFields) &&
    sameList(a.text?.ends, b.text?.ends)
  )
}

export function sameFrame(a, b) {
  return (
    sameFields(a, b, documentFields) &&
    sameFields(a.board, b.board, boardFields) &&
    sameList(a.palette, b.palette) &&
    sameList(
      a.layers,
      b.layers,
      (x, y) =>
        sameFields(x, y, layerFields) &&
        sameList(x.items, y.items) &&
        sameList(x.dividers, y.dividers) &&
        sameList(x.parts, y.parts, (a, b) => a.source === b.source && sameList(a.indices, b.indices)),
    )
  )
}

export function frameRecord(doc, reference) {
  const frame = fields(doc, documentFields)
  if (doc.palette) frame.palette = doc.palette.slice()
  if (doc.board) frame.board = fields(doc.board, boardFields)
  frame.layers = doc.layers.map((layer) => ({
    ...fields(layer, layerFields),
    ...(layer.parts?.length && {
      parts: layer.parts.map(({ source, indices }) => ({ source, indices: indices.slice() })),
    }),
    ...(layer.dividers?.length && { dividers: layer.dividers.slice() }),
    items: layer.items.map(reference),
  }))
  return frame
}
