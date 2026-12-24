import { geometry } from './geometry.js'
import { sourceKind } from './source.js'
import { gradientLine } from './gradient.js'

export const colored = (v) => !!v && v !== 'none'

// Contours sharing a color must keep their counter-wound holes together.
function contours(item) {
  const groups = new Map()
  for (const [index, d] of item.d.split(/(?=M)/).entries()) {
    const color = item.contourFills[index]
    groups.set(color, (groups.get(color) ?? '') + d)
  }
  return Array.from(groups, ([color, d]) => ({ d, color, rule: 'nonzero' }))
}

// Every consumer visits these local paint operations in the same order.
// A patch adds paint only where it intersects the channel it belongs to.
function styled(paint, source, shape) {
  if (source.gradient)
    paint.gradient = { ...source.gradient, line: gradientLine(shape.inkBounds, source.gradient) }
  if (source.pattern) {
    paint.pattern = source.pattern
    paint.strength = source.strength ?? 0.5
  }
  return paint
}

function appearance(i, shape) {
  const { d, rule } = shape
  const paints = []
  if (i.contourFills) paints.push(...contours(i))
  else if (colored(i.fill)) {
    const paint = { d, rule, color: i.fill }
    paints.push(styled(paint, i, shape))
  }
  const stroke = colored(i.stroke) && i.width > 0
  for (const [index, p] of (i.patches ?? []).entries()) {
    if (!p.stroke)
      paints.push(styled({ d: p.d, rule: 'evenodd', color: p.fill, clip: { d, rule }, index }, p, shape))
  }
  if (stroke) {
    const line = { d, rule, width: i.width, stroke: true }
    paints.push({ ...line, color: i.stroke })
    for (const [index, p] of (i.patches ?? []).entries()) {
      if (p.stroke)
        paints.push(
          styled({ ...line, color: p.fill, clip: { d: p.d, rule: 'evenodd' }, index }, p, shape),
        )
    }
  }
  return paints
}

// Serialized records remain compatible with v1. Derived local geometry and
// paint operations are shared by canvas, SVG, picking and region labeling.
// Writers replace appearance arrays and matrices instead of mutating them.
const cache = new WeakMap()
export function evaluate(item) {
  const shape = geometry(item)
  const opacity = item.opacity ?? 1
  const texture = item.penStyle?.grain ?? (item.tip === 'pencil' ? item.grain : item.texture)
  const old = cache.get(item)
  const reuse =
    old &&
    old.view.geometry === shape &&
    old.view.opacity === opacity &&
    old.view.texture === texture &&
    old.fill === item.fill &&
    old.gradient === item.gradient &&
    old.pattern === item.pattern &&
    old.strength === item.strength &&
    old.stroke === item.stroke &&
    old.width === item.width &&
    old.contourFills === item.contourFills &&
    old.patches === item.patches
  if (reuse && old.view.transform === item.m) return old.view
  const view = {
    opacity,
    texture,
    geometry: shape,
    ...(item.raster ? { imageItem: item } : {}),
    paints: reuse ? old.view.paints : appearance(item, shape),
    transform: item.m,
  }
  const { fill, gradient, stroke, width, contourFills, patches } = item
  cache.set(item, {
    view,
    fill,
    gradient,
    stroke,
    width,
    contourFills,
    patches,
    pattern: item.pattern,
    strength: item.strength,
  })
  return view
}

export function recolor(item, color) {
  if (item.raster) return
  if (colored(item.fill)) item.fill = color
  else item.stroke = color
  delete item.gradient
  delete item.pattern
  delete item.strength
  delete item.contourFills
  delete item.patches
}

// A stable contour index can only be kept on a path with independently
// editable absolute contours. Regenerating a pen/blob can change their count.
export function editableContours(item) {
  const kind = sourceKind(item)
  return (
    !item.gradient &&
    !item.raster &&
    (kind === 'path' || kind === 'text') &&
    !colored(item.stroke) &&
    item.rule !== 'evenodd' &&
    /[zZ]\s*M/.test(item.d) &&
    !item.d.includes('m')
  )
}
