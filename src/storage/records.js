import { penStyleFields } from '../geometry/pen-style.js'

// Version 1 stores scene items. The path is the portable outline, even
// when an editable source is also present. Runtime caches live off-record.
const documentFields = ['docId', 'name', 'width', 'height', 'bg']
const styleFields = [
  'preset',
  'grain',
  'depth',
  'angle',
  'shade',
  'softness',
  'offset',
  'highlight',
  'cel',
]
const layerFields = ['id', 'name', 'role', 'opacity', 'visible', 'locked', 'blend', 'clip']
const itemFields = [
  'id',
  'd',
  'fill',
  'stroke',
  'width',
  'rule',
  'size',
  'smoothing',
  'tip',
  'spine',
  'penMode',
  'opacity',
  ...penStyleFields,
  'texture',
  'pattern',
  'strength',
  'blend',
  'roundness',
  'blobOutline',
  'raster',
  'rasterWidth',
  'rasterHeight',
  'erase',
]
const gradientFields = ['type', 'angle', 'end', 'startAlpha', 'endAlpha', 'x1', 'y1', 'x2', 'y2']
const itemLists = ['contourFills', 'cuts', 'm', 'groups']
const pointFields = ['x', 'y', 'p', 'tiltX', 'tiltY', 't']
const ballFields = ['x', 'y', 'r', 'ry', 'angle', 'shape', 'subtract']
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
const patchFields = ['d', 'fill', 'stroke', 'pattern', 'strength']

function fields(record, keys) {
  const result = {}
  for (const key of keys) if (record[key] !== undefined) result[key] = record[key]
  return result
}

export function itemRecord(item) {
  const record = fields(item, itemFields)
  for (const key of itemLists) {
    const value = item[key]
    if (value !== undefined) record[key] = value?.slice() ?? value
  }
  if (item.points) record.points = item.points.map((point) => fields(point, pointFields))
  if (item.penStyle) record.penStyle = fields(item.penStyle, penStyleFields)
  if (item.gradient) record.gradient = fields(item.gradient, gradientFields)
  if (item.balls) record.balls = item.balls.map((ball) => fields(ball, ballFields))
  if (item.text) record.text = { ...fields(item.text, textFields), ends: item.text.ends.slice() }
  if (item.patches)
    record.patches = item.patches.map((patch) => ({
      ...fields(patch, patchFields),
      ...(patch.gradient && { gradient: fields(patch.gradient, gradientFields) }),
    }))
  return record
}

const equal = (a, b) => a === b
const sameFields = (a, b, keys) => a === b || (!!a && !!b && keys.every((key) => equal(a[key], b[key])))
const sameList = (a, b, compare = equal) =>
  a === b || (!!a && !!b && a.length === b.length && a.every((value, i) => compare(value, b[i])))

// Compare the stored fields in place so pen samples are copied only when edited.
export function sameItem(a, b) {
  return (
    sameFields(a, b, itemFields) &&
    sameFields(a.penStyle, b.penStyle, penStyleFields) &&
    sameFields(a.gradient, b.gradient, gradientFields) &&
    itemLists.every((key) => sameList(a[key], b[key])) &&
    sameList(a.points, b.points, (x, y) => sameFields(x, y, pointFields)) &&
    sameList(a.balls, b.balls, (x, y) => sameFields(x, y, ballFields)) &&
    sameList(
      a.patches,
      b.patches,
      (x, y) => sameFields(x, y, patchFields) && sameFields(x.gradient, y.gradient, gradientFields),
    ) &&
    sameFields(a.text, b.text, textFields) &&
    sameList(a.text?.ends, b.text?.ends)
  )
}

export function frameRecord(doc, reference) {
  const frame = fields(doc, documentFields)
  if (doc.dividers?.length) frame.dividers = doc.dividers.slice()
  if (doc.palette) frame.palette = doc.palette.slice()
  if (doc.style) frame.style = fields(doc.style, styleFields)
  frame.layers = doc.layers.map((layer) => ({
    ...fields(layer, layerFields),
    items: layer.items.map(reference),
  }))
  return frame
}
