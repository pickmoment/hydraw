import { drawBoard } from '../effects/paint.js'
import { bitmap, drawView, drawItem, pixelSize, previewCuts } from './canvas.js'
import { isSoftCut } from '../effects/edges.js'
import { evaluate } from './object.js'
import { pendingImages } from './raster.js'

const tiles = new Map()
const pending = new WeakMap()

// Only isolate objects in reach of the eraser during a drag.
function extent({ geometry, transform }) {
  const { x, y, w, h } = geometry.inkBounds
  if (!transform) return { x, y, w, h }
  const [a, b, c, d, e, f] = transform
  return {
    x: a * x + c * y + e + Math.min(0, a * w) + Math.min(0, c * h),
    y: b * x + d * y + f + Math.min(0, b * w) + Math.min(0, d * h),
    w: Math.abs(a * w) + Math.abs(c * h),
    h: Math.abs(b * w) + Math.abs(d * h),
  }
}

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

function paintLayer(doc, l, s, keep, preview) {
  const views = l.items.map(evaluate)
  const { width, height } = doc
  const old = keep && tiles.get(l.id)
  const reusable = old && old.width === width && old.height === height && old.scale === s
  if (
    reusable &&
    old.board === doc.board &&
    !preview &&
    old.views?.length === views.length &&
    views.every((v, k) => v === old.views[k])
  )
    return old.canvas
  const c = reusable ? old.canvas : bitmap(s, doc),
    ctx = c.getContext('2d')
  ctx.resetTransform()
  ctx.clearRect(0, 0, c.width, c.height)
  // The rounded backing dimensions can differ from the requested scale by
  // a fraction of a pixel. Fit each axis exactly, including small previews.
  ctx.setTransform(c.width / width, 0, 0, c.height / height, 0, 0)
  const areas =
    preview && isSoftCut(preview[0].edge) ? preview.map((stroke) => extent(evaluate(stroke))) : null
  let pendingCuts
  for (const view of views) {
    if (areas) {
      const box = extent(view)
      if (areas.some((area) => overlaps(area, box))) {
        pendingCuts ??= previewCuts(ctx, preview)
        drawView(ctx, view, view.paints, doc.board, pendingCuts)
        continue
      }
    }
    drawView(ctx, view, view.paints, doc.board)
  }
  if (preview && !areas) {
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    for (const stroke of preview) drawItem(ctx, stroke)
    ctx.restore()
  }
  if (keep)
    tiles.set(l.id, {
      views: preview ? null : views,
      board: doc.board,
      scale: s,
      width,
      height,
      canvas: c,
    })
  return c
}
export function render(doc, target, { s = 1, keep = false, transparent = false, eraser } = {}) {
  const { width: w, height: h } = pixelSize(s, doc)
  if (target.width !== w || target.height !== h) {
    target.width = w
    target.height = h
  }
  const ctx = target.getContext('2d')
  ctx.clearRect(0, 0, w, h)
  // A superseded thumbnail or editor repaint must not draw an old document.
  pending.delete(target)
  const waiting = []
  for (const layer of doc.layers)
    if (layer.visible && layer.opacity) waiting.push(...pendingImages(layer.items))
  if (waiting.length) {
    pending.set(target, waiting)
    Promise.all(waiting).then(() => {
      if (pending.get(target) === waiting) render(doc, target, { s, keep, transparent, eraser })
    })
    return target
  }
  if (keep)
    for (const [key, tile] of tiles)
      if (
        tile.width !== doc.width ||
        tile.height !== doc.height ||
        !doc.layers.some((l) => l.id === key && l.items.length)
      )
        tiles.delete(key)
  if (!transparent) {
    ctx.fillStyle = doc.bg
    ctx.fillRect(0, 0, w, h)
  }
  let below
  for (const l of doc.layers) {
    if (!l.visible || !l.items.length || !l.opacity || (l.clip && !below)) {
      below = null
      continue
    }
    let canvas = paintLayer(doc, l, s, keep, eraser?.layer === l ? eraser.items : null)
    if (l.clip) {
      const tmp = bitmap(s, doc),
        g = tmp.getContext('2d')
      g.drawImage(canvas, 0, 0)
      g.globalCompositeOperation = 'destination-in'
      g.drawImage(below, 0, 0)
      canvas = tmp
    }
    below = canvas
    ctx.save()
    ctx.globalAlpha = l.opacity
    ctx.globalCompositeOperation = l.blend === 'normal' ? 'source-over' : l.blend
    ctx.drawImage(canvas, 0, 0)
    ctx.restore()
  }
  drawBoard(ctx, doc.board, s)
  return target
}
