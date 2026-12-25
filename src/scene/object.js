import { geometry } from './geometry.js'
import { sourceKind } from './source.js'
import { inkTexture } from './pencil.js'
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
  if (source.underpaint)
    paint.underpaint = source.underpaint.map((coat) =>
      styled({ ...paint, color: coat.fill }, coat, shape),
    )
  if (source.coatOpacity != null) paint.coatOpacity = source.coatOpacity
  if (source.touches) {
    paint.touches = source.touches
    paint.bounds = shape.inkBounds
  }
  if (source.fade) paint.fade = source.fade
  if (source.edgeAlpha) paint.edgeAlpha = source.edgeAlpha
  if (source.offset) paint.offset = source.offset
  if (source.gradient)
    paint.gradient = { ...source.gradient, line: gradientLine(shape.inkBounds, source.gradient) }
  if (source.medium) {
    paint.medium = source.medium
    paint.strength = source.strength
    if (source.character != null) paint.character = source.character
    if (source.grainScale != null) paint.grainScale = source.grainScale
    if (source.grainAngle != null) paint.grainAngle = source.grainAngle
  }
  if (source.look) {
    paint.look = source.look
    paint.lookStrength = source.lookStrength ?? 0.5
  }
  return paint
}

// All coats share one hit target and one boundary in the fill solver.
export function* paintPasses(paints) {
  for (const paint of paints) {
    if (paint.underpaint) yield* paint.underpaint
    yield paint
  }
}

function appearance(i, shape) {
  const { d, rule } = shape
  const paints = []
  if (i.contourFills) paints.push(...contours(i).map((p) => styled(p, i, shape)))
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
    const base = { ...line, color: i.stroke }
    paints.push(!colored(i.fill) ? styled(base, i, shape) : base)
    for (const [index, p] of (i.patches ?? []).entries()) {
      if (p.stroke)
        paints.push(
          styled({ ...line, color: p.fill, clip: { d: p.d, rule: 'evenodd' }, index }, p, shape),
        )
    }
  }
  return paints
}

// Derived local geometry and
// paint operations are shared by canvas, SVG, picking and region labeling.
// Writers replace appearance arrays and matrices instead of mutating them.
const cache = new WeakMap()
export function evaluate(item) {
  const shape = geometry(item)
  const opacity = item.opacity ?? 1
  const texture = item.penStyle?.grain ?? item.texture
  const ink = inkTexture(item)
  const old = cache.get(item)
  const reuse =
    old &&
    old.view.geometry === shape &&
    old.view.opacity === opacity &&
    old.view.texture === texture &&
    old.view.ink === ink &&
    old.fill === item.fill &&
    old.gradient === item.gradient &&
    old.medium === item.medium &&
    old.strength === item.strength &&
    old.character === item.character &&
    old.grainScale === item.grainScale &&
    old.grainAngle === item.grainAngle &&
    old.look === item.look &&
    old.lookStrength === item.lookStrength &&
    old.fade === item.fade &&
    old.edgeAlpha === item.edgeAlpha &&
    old.offset === item.offset &&
    old.touches === item.touches &&
    old.underpaint === item.underpaint &&
    old.coatOpacity === item.coatOpacity &&
    old.stroke === item.stroke &&
    old.width === item.width &&
    old.contourFills === item.contourFills &&
    old.patches === item.patches
  if (reuse && old.view.transform === item.m) return old.view
  const view = {
    opacity,
    texture,
    ink,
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
    medium: item.medium,
    strength: item.strength,
    character: item.character,
    grainScale: item.grainScale,
    grainAngle: item.grainAngle,
    look: item.look,
    lookStrength: item.lookStrength,
    fade: item.fade,
    edgeAlpha: item.edgeAlpha,
    offset: item.offset,
    touches: item.touches,
    underpaint: item.underpaint,
    coatOpacity: item.coatOpacity,
  })
  return view
}

export function recolor(item, color) {
  if (item.raster) return
  if (colored(item.fill)) item.fill = color
  else item.stroke = color
  delete item.gradient
  delete item.medium
  delete item.strength
  delete item.character
  delete item.grainScale
  delete item.grainAngle
  delete item.look
  delete item.lookStrength
  delete item.fade
  delete item.edgeAlpha
  delete item.offset
  delete item.touches
  delete item.underpaint
  delete item.coatOpacity
  delete item.contourFills
  delete item.patches
}

// A stable contour index can only be kept on a path with independently
// editable absolute contours. Regenerating a pen can change their count.
export function editableContours(item) {
  const kind = sourceKind(item)
  return (
    !item.gradient &&
    !item.underpaint &&
    !item.raster &&
    (kind === 'path' || kind === 'text') &&
    !colored(item.stroke) &&
    item.rule !== 'evenodd' &&
    /[zZ]\s*M/.test(item.d) &&
    !item.d.includes('m')
  )
}
