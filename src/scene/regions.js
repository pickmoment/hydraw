import paper from 'paper'
import { bitmap, drawView } from './canvas.js'
import { editableContours, evaluate } from './object.js'
import { layerEditable, layerVisible, visiblePaintLayers } from './hierarchy.js'
import { hit } from './hit-test.js'
import { isPen } from './source.js'
import { id, matrix, values, local } from './model.js'
import { edgeScale } from '../effects/edges.js'
import { pickerHex } from './gradient.js'
import { connectedGlyphContours } from '../geometry/glyph.js'
import { prepareFill, traceFill } from '../geometry/fill.js'
import { targets } from '../geometry/divider-snap.js'

// Connectivity always comes from the label plane. When a complete component
// has stable contour indices we can recolor the curves without tracing them.
function surface(sources, p) {
  const target = hit({ layers: sources }, p, null, true, 0)
  if (!target) return null
  const { i, paint, q } = target
  if (!paint.stroke && paint.index == null && editableContours(i)) {
    const contours = i.d.split(/(?=M)/)
    if (contours.length <= 128) {
      const part = connectedGlyphContours(i.d, q)
      if (part && part.size < contours.length) {
        const d = contours.filter((_, n) => part.has(n)).join('')
        return { ...target, paint: { ...paint, d }, part, count: contours.length }
      }
    }
  }
  return target
}

function boundaryMask(doc, { sources, dividers }, subject, ctx) {
  const { width, height } = doc
  // A fade and its texture do not change the geometry of a painted region.
  const opaque = (p) => ({
    ...p,
    color: '#000',
    gradient: undefined,
    medium: undefined,
    look: undefined,
    fade: 0,
    offset: 0,
    touches: undefined,
    underpaint: undefined,
    coatOpacity: undefined,
  })
  let labels
  if (subject) {
    const { paint, n } = subject
    const view = { ...subject.view, opacity: 1, texture: 0 }
    const above = view.paints.slice(n + 1)
    // The label represents coverage, independently of the current color's alpha.
    drawView(ctx, view, [opaque(paint)])
    // An outline belongs to the stroke channel. Keep it out of the fill
    // label even when its center line runs through the owner's interior.
    if (!paint.stroke) {
      ctx.globalCompositeOperation = 'destination-out'
      drawView(ctx, view, above.filter((p) => p.stroke).map(opaque))
      ctx.globalCompositeOperation = 'source-over'
    }
    const pixels = ctx.getImageData(0, 0, width, height).data
    labels = new Uint8Array(width * height)
    for (let i = 0; i < labels.length; i++) labels[i] = pixels[i * 4 + 3] >= 128 ? 1 : 0
    ctx.clearRect(doc.ox ?? 0, doc.oy ?? 0, width, height)
    drawView(ctx, view, above.filter((p) => !!p.stroke === !!paint.stroke).map(opaque))
  }
  for (const layer of sources.slice(subject ? sources.indexOf(subject.l) : 0)) {
    const start = layer === subject?.l ? layer.items.indexOf(subject.i) + 1 : 0
    for (let k = start; k < layer.items.length; k++) {
      const view = evaluate(layer.items[k])
      drawView(
        ctx,
        view.texture || view.opacity < 1 ? { ...view, opacity: 1, texture: 0 } : view,
        view.paints.map(opaque),
      )
    }
  }
  return {
    width,
    height,
    ox: doc.ox,
    oy: doc.oy,
    labels,
    dividers,
    data: ctx.getImageData(0, 0, width, height).data,
  }
}

function localPath(item, d) {
  if (!item.m) return d
  const outline = new paper.CompoundPath({ pathData: d, insert: false })
  outline.transform(new paper.Matrix(...values(matrix(item).inverse())))
  return outline.pathData
}

// Freeze the connected area at pointer down, before any brush marks are applied.
export function touchFace(doc, pin, p) {
  const sources = visiblePaintLayers(doc.layers)
  const subject = hit(doc, p, pin, true, 0)
  if (
    !subject ||
    !layerEditable(subject.l, pin) ||
    subject.i.raster ||
    isPen(subject.i) ||
    !subject.paint.medium ||
    !subject.paint.strength ||
    subject.paint.stroke ||
    !subject.view.opacity
  )
    return
  // Test the pigment in isolation. A background or a lower layer may show
  // through a transparent stop or a margin left by a negative edge offset.
  const sample = bitmap(1, { width: 1, height: 1 }).getContext('2d')
  sample.translate(0.5 - p.x, 0.5 - p.y)
  drawView(sample, subject.view, [
    { ...subject.paint, touches: undefined, medium: undefined, look: undefined },
  ])
  if (!sample.getImageData(0, 0, 1, 1).data[3]) return
  const ctx = bitmap(1, doc).getContext('2d', { willReadFrequently: true })
  const dividers = doc.layers.filter(layerVisible).flatMap((layer) => layer.dividers ?? [])
  const boundaries = boundaryMask(doc, { sources, dividers }, subject, ctx)
  const region = traceFill(boundaries, p.x, p.y, 0, true)
  if (!region) return
  const {
    i,
    paint: { index },
  } = subject
  const target = index == null ? i : i.patches[index]
  const clip = region.d ? localPath(i, region.d) : i.contourFills ? subject.paint.d : undefined
  return { i, index, previous: target.touches ?? [], clip }
}

const coatFields = [
  'fill',
  'gradient',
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
  'touches',
  'coatOpacity',
]

// Only a new application adds a coat. Sliders and gradient handles edit
// the current paint in place, without copying geometry or accumulating color.
export function setFaceStyle({ i, index }, color, style, a, b, apply = false) {
  const target = index == null ? i : { ...i.patches[index] }
  if (apply) {
    if (style?.overpaint && target.fill) {
      const coat = {}
      for (const key of coatFields) if (target[key] != null) coat[key] = target[key]
      target.underpaint = [...(target.underpaint ?? []), coat]
    } else delete target.underpaint
    delete target.touches
  }
  if (style?.overpaint) target.coatOpacity = style.coatOpacity
  else delete target.coatOpacity
  target.fill = color
  delete target.gradient
  delete target.medium
  delete target.strength
  delete target.character
  delete target.grainScale
  delete target.grainAngle
  delete target.look
  delete target.lookStrength
  if (style?.fade) target.fade = style.fade / edgeScale(i)
  else delete target.fade
  if (style?.edgeAlpha) target.edgeAlpha = style.edgeAlpha
  else delete target.edgeAlpha
  if (style?.offset) target.offset = style.offset
  else delete target.offset
  if (style?.medium && style.medium !== 'plain') {
    target.medium = style.medium
    target.strength = style.strength
    if (style.character != null && style.character !== 0.5) target.character = style.character
    if (style.grainScale != null && style.grainScale !== 1) target.grainScale = style.grainScale
    if (style.grainAngle) target.grainAngle = style.grainAngle
  }
  if (style?.look && style.look !== 'plain') {
    target.look = style.look
    target.lookStrength = style.lookStrength ?? 0.5
  }
  if (style?.type && style.type !== 'solid') {
    const { type, end, startAlpha, endAlpha } = style
    const { x: x1, y: y1 } = local(i, a)
    const { x: x2, y: y2 } = local(i, b)
    const angle = ((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI + 360) % 360
    target.fill = pickerHex(color)
    target.gradient = { type, end, startAlpha, endAlpha, x1, y1, x2, y2, angle }
  }
  if (index != null) i.patches = i.patches.with(index, target)
}

function paintSurface(subject, region, color) {
  const {
    i,
    part,
    count,
    paint: { index, stroke },
  } = subject
  if (region.d) {
    const d = localPath(i, region.d)
    const patches = i.patches ?? []
    if (patches.at(-1)?.d !== d || !!patches.at(-1).stroke !== !!stroke)
      i.patches = [...patches, { d, ...(stroke ? { stroke: true } : {}) }]
    return { i, index: i.patches.length - 1 }
  } else if (index != null) return { i, index }
  else if (stroke) i.stroke = color
  else if (part) {
    const fills = i.contourFills?.slice() ?? Array(count).fill(i.fill)
    for (const n of part) fills[n] = color
    if (fills.every((fill) => fill === color)) {
      delete i.contourFills
      i.fill = color
    } else i.contourFills = fills
  } else return { i }
}

// Bound the raster pass by the selected object, or by all visible boundaries
// for bare paper. Leave space for gap closing and the unbounded border test.
function windowFor(doc, views, subject, dividers, gap) {
  const { width, height } = doc
  const full = { width, height, ox: 0, oy: 0 }
  if (width * height < 262144 || (!subject && views.length > 128)) return full
  let left = width,
    top = height,
    right = 0,
    bottom = 0
  function extend(x, y) {
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x)
    bottom = Math.max(bottom, y)
  }
  for (const view of subject ? [subject.view] : views) {
    const { x, y, w, h } = view.geometry.inkBounds
    const [a, b, c, d, e, f] = view.transform ?? [1, 0, 0, 1, 0, 0]
    for (const u of [x, x + w]) for (const v of [y, y + h]) extend(a * u + c * v + e, b * u + d * v + f)
  }
  if (!subject && dividers?.length) {
    for (const { bounds } of targets(dividers)) {
      extend(bounds.left, bounds.top)
      extend(bounds.right, bounds.bottom)
    }
  }
  const margin = Math.ceil(gap) + 3
  const ox = Math.max(0, Math.floor(left) - margin)
  const oy = Math.max(0, Math.floor(top) - margin)
  return {
    ox,
    oy,
    width: Math.min(width, Math.ceil(right) + margin) - ox,
    height: Math.min(height, Math.ceil(bottom) + margin) - oy,
  }
}

let previous
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])

function solver(doc, reference, subject, gap) {
  const { sources, dividers = [] } = reference
  const { width, height } = doc
  const views = sources.flatMap((l) => l.items.map(evaluate))
  if (!views.length) return prepareFill({ width, height, dividers }, 0)
  // Views are immutable snapshots. Changes to geometry, patch order or
  // transforms invalidate the most recent preview and its prepared mask.
  const signature = [width, height, gap, subject?.view, subject?.n, subject?.paint.d]
  if (
    previous &&
    same(previous.signature, signature) &&
    same(previous.views, views) &&
    same(previous.dividers, dividers)
  )
    return previous.solve
  function prepare(box) {
    if (box.width <= 0 || box.height <= 0) return () => null
    const ctx = bitmap(1, box).getContext('2d', { willReadFrequently: true })
    ctx.translate(-box.ox, -box.oy)
    const mask = boundaryMask(box, reference, subject, ctx)
    mask.cropped = box.width !== width || box.height !== height
    if (dividers.length && (box.ox || box.oy)) {
      const shift = new paper.Matrix().translate(-box.ox, -box.oy)
      mask.dividers = targets(dividers).map((path) => path.getPathData(shift, 10))
    }
    return prepareFill(mask, gap, subject ? 1 : 0)
  }
  // Keep small interior fills cheap. Only expand once a sketch sample
  // escapes the crop, then reuse the full mask for the rest of the drag.
  const box = windowFor(doc, views, subject, dividers, gap)
  const full = { width, height, ox: 0, oy: 0 }
  const background = !subject && dividers.length
  let expand = background && box.width * box.height < (width * height) / 2
  let sample = prepare(background && !expand ? full : box)
  function solve(x, y, reuse) {
    const result = sample(x, y, reuse)
    if (result || !expand) return result
    expand = false
    sample = prepare(full)
    return sample(x, y, reuse)
  }
  previous = { signature, views, dividers: dividers.slice(), solve }
  return solve
}

const faceKey = (i, channel = 'base') => i.id + ':' + channel
function surfaceKey({ i, part, paint }) {
  if (part) return faceKey(i, 'contour-' + Math.min(...part))
  return faceKey(i, paint.index ?? (paint.stroke ? 'stroke' : 'base'))
}

function styled(style) {
  return (
    style &&
    (style.overpaint ||
      (style.type && style.type !== 'solid') ||
      (style.medium && style.medium !== 'plain') ||
      (style.look && style.look !== 'plain') ||
      style.fade ||
      style.offset)
  )
}

const locked = '레이어의 잠금 또는 숨김을 해제해 주세요.'
function probe(doc, reference, destination, p, gap, style, visited) {
  const { sources, mode, dividers } = reference
  if (!(p.x >= 0 && p.y >= 0 && p.x < doc.width && p.y < doc.height))
    return { warning: '캔버스 안을 눌러 주세요.' }
  const subject = sources.some((l) => l.items.length) ? surface(sources, p) : null
  if (style?.protectLines && (subject?.paint.stroke || (subject && isPen(subject.i))))
    return { warning: '선화 보호가 켜져 있어요. 선 안쪽의 면을 눌러 주세요.' }
  const direct =
    subject &&
    !subject.i.raster &&
    destination.id === subject.l.id &&
    (mode === 'all' || mode === 'current' || subject.i.bucket)
  const key = direct && surfaceKey(subject)
  if (key && visited?.has(key)) return { warning: '' }
  // Whole strokes and independent contours have simple color channels only.
  // Trace a clipped patch for any appearance that requires a style target.
  const reusable =
    direct &&
    (subject.paint.index != null ||
      (styled(style) || styled(subject.i)
        ? !subject.part && !subject.paint.stroke && !subject.i.contourFills
        : subject.part || !subject.i.contourFills))
  const region = solver(doc, reference, subject, gap)(p.x, p.y, !!visited && !!reusable)
  if (!region) {
    if (subject) return { warning: '경계 위에 있어요. 면 안쪽을 눌러 주세요.' }
    if (dividers?.length)
      return { open: true, warning: '열린 영역이에요. 밑그림의 영역 확인으로 틈을 찾아보세요.' }
    return { open: true, warning: '닫힌 영역을 찾지 못했어요. 영역 확인에서 틈새 허용치를 찾아보세요.' }
  }
  return { subject, direct, key, region }
}

export function previewFill(doc, reference, destination, point, gap = 0, style) {
  if (!layerEditable(destination)) return { warning: locked }
  if (reference.warning) return { warning: reference.warning }
  const { region, warning, open } = probe(doc, reference, destination, point, gap, style)
  return region ? { d: region.d } : { warning, open }
}

// A drag sees the boundaries at pointer-down. New fills and their traced
// patch edges must not subdivide later samples or invalidate the wall mask.
const gestures = new WeakMap()
function freeze(reference, destination) {
  const live = new Map()
  const sources = reference.sources.map((l) => {
    if (l.id !== destination.id) return l
    const items = l.items.map((item) => {
      const copy = { ...item }
      live.set(copy, item)
      return copy
    })
    return { ...l, items }
  })
  return { ...reference, sources, live }
}

export function fillAt(
  doc,
  reference,
  destination,
  points,
  color,
  gap = 0,
  style,
  onPaint,
  visited = new Set(),
) {
  if (!layerEditable(destination)) return locked
  if (reference.warning) return reference.warning
  if (!gestures.has(visited)) gestures.set(visited, freeze(reference, destination))
  const frozen = gestures.get(visited)
  let applied = false,
    message = ''
  for (const p of points) {
    const { subject, direct, key, region, warning } = probe(
      doc,
      frozen,
      destination,
      p,
      gap,
      style,
      visited,
    )
    if (!region) {
      if (warning) message ||= warning
      continue
    }
    let face
    if (region.d) {
      const route = 'path:' + (key || '') + ':' + region.d
      if (visited.has(route)) continue
      visited.add(route)
    }
    if (direct) {
      face = paintSurface({ ...subject, i: frozen.live.get(subject.i) }, region, color)
      if (!face) visited.add(key)
    } else {
      const previous =
        destination.items.some((i) => i.bucket && i.d === region.d) &&
        hit(doc, p, destination.id, false, 0)?.i
      if (
        previous?.bucket &&
        !previous.stroke &&
        !previous.m &&
        !previous.cuts &&
        previous.d === region.d
      )
        face = { i: previous }
      else {
        const i = { id: id(), d: region.d, rule: 'evenodd', bucket: true }
        destination.items.push(i)
        face = { i }
      }
    }
    if (face) {
      const target = faceKey(face.i, face.index)
      if (visited.has(target)) continue
      visited.add(target)
      setFaceStyle(face, color, style, p, p.end, true)
      onPaint?.(face, p)
    }
    applied = true
  }
  if (!applied) return message
}
