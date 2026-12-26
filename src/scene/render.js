import { drawBoard } from '../effects/paint.js'
import { styledBoard } from '../effects/materials.js'
import { bitmap, drawView, drawItem, pixelSize, previewCuts } from './canvas.js'
import { isSoftCut } from '../effects/edges.js'
import { evaluate } from './object.js'
import { transformedBounds } from './geometry.js'
import { pendingImages } from './raster.js'
import { visiblePaintLayers } from './hierarchy.js'

const tiles = new Map()
const pending = new WeakMap()

// Only isolate objects in reach of the eraser during a drag.
function extent({ geometry, transform }) {
  return transform ? transformedBounds(geometry.inkBounds, ...transform) : geometry.inkBounds
}

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

function paintLayer(doc, l, s, keep, eraser, drawing) {
  const preview = eraser?.items
  const views = l.items.map(evaluate)
  const { width, height } = doc
  const old = keep && tiles.get(l.id)
  const sameSize = old && old.width === width && old.height === height && old.scale === s
  const samePrefix =
    sameSize &&
    old.board === doc.board &&
    old.look === doc.look &&
    old.lookStrength === doc.lookStrength &&
    !preview &&
    old.views &&
    (old.views.length === views.length || (drawing && old.views.length < views.length)) &&
    old.views.every((v, k) => v === views[k])
  if (samePrefix && old.views.length === views.length) return old.canvas
  // Keep the settled strokes intact while the pen tail changes each frame.
  // On release repaint from scratch for the same rounding as a fresh export.
  let c = sameSize ? old.canvas : bitmap(s, doc)
  if (samePrefix) c = old.preview ??= bitmap(s, doc)
  const ctx = c.getContext('2d')
  ctx.resetTransform()
  if (samePrefix) {
    ctx.globalCompositeOperation = 'copy'
    ctx.drawImage(old.canvas, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
  } else ctx.clearRect(0, 0, c.width, c.height)
  // The rounded backing dimensions can differ from the requested scale by
  // a fraction of a pixel. Fit each axis exactly, including small previews.
  ctx.setTransform(c.width / width, 0, 0, c.height / height, 0, 0)
  const areas =
    preview && (eraser.ids || isSoftCut(preview[0].edge))
      ? preview.map((stroke) => extent(evaluate(stroke)))
      : null
  let pendingCuts
  const board = styledBoard(doc)
  for (let i = samePrefix ? old.views.length : 0; i < views.length; i++) {
    const view = views[i]
    if (areas && (!eraser.ids || eraser.ids.has(l.items[i].id))) {
      const box = extent(view)
      if (areas.some((area) => overlaps(area, box))) {
        pendingCuts ??= previewCuts(ctx, preview)
        drawView(ctx, view, view.paints, board, pendingCuts)
        continue
      }
    }
    drawView(ctx, view, view.paints, board)
  }
  if (preview && !areas) {
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    for (const stroke of preview) drawItem(ctx, stroke)
    ctx.restore()
  }
  if (keep && !samePrefix)
    tiles.set(l.id, {
      views: preview ? null : views,
      board: doc.board,
      look: doc.look,
      lookStrength: doc.lookStrength,
      scale: s,
      width,
      height,
      canvas: c,
    })
  return c
}
export function render(doc, target, options = {}) {
  const { s = 1, keep = false, transparent = false, eraser, penLayer } = options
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
  const layers = visiblePaintLayers(doc.layers)
  for (const layer of layers) waiting.push(...pendingImages(layer.items))
  if (waiting.length) {
    pending.set(target, waiting)
    Promise.all(waiting).then(() => {
      if (pending.get(target) === waiting) render(doc, target, options)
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
  let base, clipped
  for (const l of layers) {
    let canvas = paintLayer(doc, l, s, keep, eraser?.layer === l ? eraser : null, penLayer === l)
    if (l.clip) {
      clipped ??= bitmap(s, doc)
      const g = clipped.getContext('2d')
      g.globalCompositeOperation = 'copy'
      g.drawImage(canvas, 0, 0)
      g.globalCompositeOperation = 'destination-in'
      g.drawImage(base, 0, 0)
      canvas = clipped
    } else base = canvas
    ctx.save()
    ctx.globalAlpha = l.opacity
    ctx.globalCompositeOperation = l.blend === 'normal' ? 'source-over' : l.blend
    ctx.drawImage(canvas, 0, 0)
    ctx.restore()
  }
  drawBoard(ctx, doc.board, s)
  return target
}
