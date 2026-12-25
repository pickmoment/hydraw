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
import { traceFill } from '../geometry/fill.js'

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
    fade: 0,
    offset: 0,
    touches: undefined,
    underpaint: undefined,
    coatOpacity: undefined,
  })
  let labels
  if (subject) {
    const { view, paint, n } = subject
    const above = view.paints.slice(n + 1)
    // The label represents coverage, independently of the current color's alpha.
    drawView(ctx, { ...view, opacity: 1, texture: 0 }, [opaque(paint)])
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
    ctx.clearRect(0, 0, width, height)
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
  drawView(sample, subject.view, [{ ...subject.paint, touches: undefined, medium: undefined }])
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

// Only a new application adds a coat. Sliders and gradient handles edit
// the current paint in place, without copying geometry or accumulating color.
export function setFaceStyle({ i, index }, color, style, a, b, apply = false) {
  const target = index == null ? i : { ...i.patches[index] }
  if (apply) {
    if (style?.overpaint && target.fill) {
      const { fill, gradient, medium, strength, offset, fade, edgeAlpha, touches, coatOpacity } = target
      target.underpaint = [
        ...(target.underpaint ?? []),
        { fill, gradient, medium, strength, offset, fade, edgeAlpha, touches, coatOpacity },
      ]
    } else delete target.underpaint
    delete target.touches
  }
  if (style?.overpaint) target.coatOpacity = style.coatOpacity
  else delete target.coatOpacity
  target.fill = color
  delete target.gradient
  delete target.medium
  delete target.strength
  if (style?.fade) target.fade = style.fade / edgeScale(i)
  else delete target.fade
  if (style?.edgeAlpha) target.edgeAlpha = style.edgeAlpha
  else delete target.edgeAlpha
  if (style?.offset) target.offset = style.offset
  else delete target.offset
  if (style?.medium && style.medium !== 'plain') {
    target.medium = style.medium
    target.strength = style.strength
  }
  if (style && style.type !== 'solid') {
    const { type, end, startAlpha, endAlpha } = style
    const { x: x1, y: y1 } = local(i, a)
    const { x: x2, y: y2 } = local(i, b)
    const angle = ((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI + 360) % 360
    target.fill = pickerHex(color)
    target.gradient = { type, end, startAlpha, endAlpha, x1, y1, x2, y2, angle }
  }
  if (index != null) i.patches = i.patches.with(index, target)
}

function paintSurface(subject, region, color, overpaint) {
  const {
    i,
    part,
    count,
    paint: { index, stroke },
  } = subject
  if (!region.wholeLabel || (overpaint && region.d)) {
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

export function fillAt(doc, reference, destination, points, color, gap, style, onPaint) {
  if (!layerEditable(destination)) return '레이어의 잠금 또는 숨김을 해제해 주세요.'
  const { sources, mode } = reference
  const ctx = bitmap(1, doc).getContext('2d', { willReadFrequently: true })
  let applied = false
  const coated = new Set()
  for (const p of points) {
    ctx.clearRect(0, 0, doc.width, doc.height)
    const subject = surface(sources, p)
    const direct =
      subject &&
      !subject.i.raster &&
      (mode === 'all' || mode === 'current') &&
      destination.id === subject.l.id
    const boundaries = boundaryMask(doc, reference, subject, ctx)
    if (subject && !boundaries.labels[Math.floor(p.y) * doc.width + Math.floor(p.x)]) continue
    const styled =
      style &&
      (style.overpaint ||
        style.type !== 'solid' ||
        style.medium !== 'plain' ||
        style.fade ||
        style.offset)
    const reusable =
      direct &&
      (subject.paint.index != null ||
        (styled
          ? !subject.part && !subject.paint.stroke && !subject.i.contourFills
          : subject.part || !subject.i.contourFills))
    const region = traceFill(boundaries, p.x, p.y, gap, !!reusable)
    if (!region) continue
    let face
    if (direct) face = paintSurface(subject, region, color, style?.overpaint)
    else {
      const previous = hit(doc, p, destination.id, false, 0)?.i
      if (
        previous?.rule === 'evenodd' &&
        !previous.stroke &&
        !previous.m &&
        !previous.cuts &&
        previous.d === region.d
      )
        face = { i: previous }
      else {
        const i = { id: id(), d: region.d, rule: 'evenodd' }
        destination.items.push(i)
        face = { i }
      }
    }
    if (face) {
      // Several symmetry copies can land on the same connected face.
      const key = face.i.id + ':' + (face.index ?? 'base')
      if (style?.overpaint && coated.has(key)) continue
      setFaceStyle(face, color, style, p, p.end, true)
      if (style?.overpaint) coated.add(key)
      onPaint?.(face)
    }
    applied = true
  }
  if (!applied) {
    if (!sources.length) return '밑그림으로 닫힌 영역 안을 눌러 주세요.'
    return '닫힌 영역을 탭하거나 틈새 허용치를 높여 보세요.'
  }
}
