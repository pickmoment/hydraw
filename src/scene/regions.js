import paper from 'paper'
import { bitmap, drawView } from './canvas.js'
import { evaluate } from './object.js'
import { editableContours } from './object.js'
import { layerEditable } from './hierarchy.js'
import { hit } from './hit-test.js'
import { id, matrix, values } from './model.js'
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

function boundaryMask(doc, sources, subject, ctx) {
  const { width, height } = doc
  let labels
  if (subject) {
    const { view, paint, n } = subject
    const above = view.paints.slice(n + 1)
    // The label represents coverage, independently of the current color's alpha.
    drawView(ctx, { ...view, opacity: 1, texture: 0 }, [
      { ...paint, gradient: undefined, color: '#000' },
    ])
    // An outline belongs to the stroke channel. Keep it out of the fill
    // label even when its center line runs through the owner's interior.
    if (!paint.stroke) {
      ctx.globalCompositeOperation = 'destination-out'
      drawView(
        ctx,
        view,
        above.filter((p) => p.stroke).map((p) => ({ ...p, color: '#000' })),
      )
      ctx.globalCompositeOperation = 'source-over'
    }
    const pixels = ctx.getImageData(0, 0, width, height).data
    labels = new Uint8Array(width * height)
    for (let i = 0; i < labels.length; i++) labels[i] = pixels[i * 4 + 3] >= 128 ? 1 : 0
    ctx.clearRect(0, 0, width, height)
    drawView(
      ctx,
      view,
      above.filter((p) => !!p.stroke === !!paint.stroke),
    )
  }
  for (const layer of sources.slice(subject ? sources.indexOf(subject.l) : 0)) {
    const start = layer === subject?.l ? layer.items.indexOf(subject.i) + 1 : 0
    for (let k = start; k < layer.items.length; k++) {
      const view = evaluate(layer.items[k])
      drawView(ctx, view.texture || view.opacity < 1 ? { ...view, opacity: 1, texture: 0 } : view)
    }
  }
  return { width, height, labels, data: ctx.getImageData(0, 0, width, height).data }
}

function localPath(item, d) {
  if (!item.m) return d
  const outline = new paper.CompoundPath({ pathData: d, insert: false })
  outline.transform(new paper.Matrix(...values(matrix(item).inverse())))
  return outline.pathData
}

function paintSurface(subject, region, color) {
  const {
    i,
    part,
    count,
    paint: { index, stroke },
  } = subject
  if (!region.wholeLabel) {
    const d = localPath(i, region.d)
    const patches = i.patches ?? []
    if (patches.at(-1)?.d === d && !!patches.at(-1).stroke === !!stroke)
      i.patches = patches.with(-1, { ...patches.at(-1), fill: color })
    else i.patches = [...patches, { d, fill: color, ...(stroke ? { stroke: true } : {}) }]
  } else if (index != null) i.patches = i.patches.with(index, { ...i.patches[index], fill: color })
  else if (stroke) i.stroke = color
  else if (part) {
    const fills = i.contourFills?.slice() ?? Array(count).fill(i.fill)
    for (const n of part) fills[n] = color
    if (fills.every((fill) => fill === color)) {
      delete i.contourFills
      i.fill = color
    } else i.contourFills = fills
  } else {
    i.fill = color
    delete i.gradient
  }
}

export function fillAt(doc, sources, destination, mode, pin, points, color, gap) {
  const ctx = bitmap(1, doc).getContext('2d', { willReadFrequently: true })
  let applied = false,
    locked = false
  for (const p of points) {
    ctx.clearRect(0, 0, doc.width, doc.height)
    const subject = surface(sources, p)
    const direct =
      subject &&
      !subject.i.raster &&
      (mode === 'all' || mode === 'current') &&
      (!pin || pin === subject.l.id)
    const layer = direct ? subject.l : destination
    if (!layer || !layerEditable(layer, pin)) {
      locked = true
      continue
    }
    const boundaries = boundaryMask(doc, sources, subject, ctx)
    if (subject && !boundaries.labels[Math.floor(p.y) * doc.width + Math.floor(p.x)]) continue
    const reusable = direct && (subject.part || subject.paint.index != null || !subject.i.contourFills)
    const region = traceFill(boundaries, p.x, p.y, gap, !!reusable)
    if (!region) continue
    if (direct) paintSurface(subject, region, color)
    else {
      const previous = hit(doc, p, destination.id, false, 0)?.i
      if (
        previous?.rule === 'evenodd' &&
        !previous.gradient &&
        !previous.stroke &&
        !previous.m &&
        !previous.cuts &&
        previous.d === region.d
      )
        previous.fill = color
      else destination.items.push({ id: id(), d: region.d, fill: color, rule: 'evenodd' })
    }
    applied = true
  }
  if (!applied)
    return locked
      ? '레이어의 잠금 또는 숨김을 해제해 주세요.'
      : '닫힌 영역을 탭하거나 틈새 허용치를 높여 보세요.'
}
