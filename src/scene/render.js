import { drawBoard } from '../effects/paint.js'
import { styledBoard } from '../effects/materials.js'
import { bitmap, drawView, drawItem, drawLiveStroke, pixelSize, previewCuts } from './canvas.js'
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

function paintLayer(doc, l, s, cache, eraser) {
  const preview = eraser?.items
  const { width, height } = doc
  const old = cache?.get(l.id)
  const sameSize = old && old.width === width && old.height === height && old.scale === s
  const reusable =
    sameSize &&
    old.board === doc.board &&
    old.look === doc.look &&
    old.lookStrength === doc.lookStrength &&
    !preview
  // Only animation snapshots have immutable item arrays. The live editor
  // still checks individual views for in-place edits and eraser previews.
  if (reusable && old.items === l.items) return old.canvas
  const views = l.items.map(evaluate)
  if (reusable && old.views?.length === views.length && old.views.every((v, k) => v === views[k]))
    return old.canvas
  const c = sameSize ? old.canvas : bitmap(s, doc)
  const ctx = c.getContext('2d')
  ctx.resetTransform()
  ctx.clearRect(0, 0, c.width, c.height)
  // The rounded backing dimensions can differ from the requested scale by
  // a fraction of a pixel. Fit each axis exactly, including small previews.
  ctx.setTransform(c.width / width, 0, 0, c.height / height, 0, 0)
  const areas =
    preview && (eraser.ids || isSoftCut(preview[0].edge))
      ? preview.map((stroke) => extent(evaluate(stroke)))
      : null
  let pendingCuts
  const board = styledBoard(doc)
  for (let i = 0; i < views.length; i++) {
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
  if (cache)
    cache.set(l.id, {
      views: cache === tiles && !preview ? views : null,
      items: cache === tiles ? null : l.items,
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

function drawStroke(ctx, doc, items) {
  ctx.save()
  ctx.setTransform(ctx.canvas.width / doc.width, 0, 0, ctx.canvas.height / doc.height, 0, 0)
  drawLiveStroke(ctx, items, styledBoard(doc))
  ctx.restore()
}

// A translucent, blended or clipped layer must include the live ink before
// compositing. Otherwise the top layer can draw it straight onto the target.
function withStroke(doc, layer, canvas, items) {
  const tile = tiles.get(layer.id)
  const preview = (tile.preview ??= bitmap(1, canvas))
  const ctx = preview.getContext('2d')
  ctx.globalCompositeOperation = 'copy'
  ctx.drawImage(canvas, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  drawStroke(ctx, doc, items)
  return preview
}

// One private pool per animation consumer. Never displace editor/pen tiles or
// retain an entire movie's worth of full-resolution intermediate bitmaps.
export function createFrameRenderer() {
  const frameTiles = new Map()
  let width, height
  return (doc, target, options = {}) => {
    const size = pixelSize(options.s ?? 1, doc)
    if (size.width !== width || size.height !== height) {
      frameTiles.clear()
      width = size.width
      height = size.height
    }
    return render(doc, target, { ...options, frameTiles })
  }
}

export function render(doc, target, options = {}) {
  const { s = 1, keep = false, transparent = false, eraser } = options
  const pen = keep && options.pen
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
  // A gesture owns only the settled layer references. The first frame checks
  // all images and views. Release and cancellation resume normal validation.
  const settled = pen ? (pen.settled ??= new Map()) : null
  for (const layer of layers) if (!settled?.has(layer)) waiting.push(...pendingImages(layer.items))
  if (waiting.length) {
    pending.set(target, waiting)
    Promise.all(waiting).then(() => {
      if (pending.get(target) === waiting) render(doc, target, options)
    })
    return target
  }
  if (keep && !settled?.size)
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
    const live =
      pen?.layer === l && pen.items.every((item, i) => l.items.at(i - pen.items.length) === item)
    let canvas = settled?.get(l)
    if (!canvas) {
      const layer = live ? { ...l, items: l.items.slice(0, -pen.items.length) } : l
      const pool = options.frameTiles
      const keepFrame = pool && (pool.has(l.id) || (pool.size + 1) * w * h <= 8_000_000)
      canvas = paintLayer(
        doc,
        layer,
        s,
        keep ? tiles : keepFrame ? pool : null,
        eraser?.layer === l ? eraser : null,
      )
      settled?.set(l, canvas)
    }
    const direct = live && l === layers.at(-1) && !l.clip && l.opacity === 1 && l.blend === 'normal'
    if (live && !direct) canvas = withStroke(doc, l, canvas, pen.items)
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
    if (direct) drawStroke(ctx, doc, pen.items)
    ctx.restore()
  }
  drawBoard(ctx, doc.board, s)
  return target
}
