import { evaluate, paintPasses } from './object.js'
import { transformedBounds } from './geometry.js'
import { rasterImage } from './raster.js'
import { pencilTile } from './pencil.js'
import { paintLayers, tilePattern, washPaint } from '../effects/paint.js'
import { applyLooks } from '../effects/looks.js'
import { edgeBands } from '../effects/edges.js'
export { colored } from './object.js'

export function pixelSize(s, doc) {
  return {
    width: Math.max(1, Math.round(doc.width * s)),
    height: Math.max(1, Math.round(doc.height * s)),
  }
}

export function bitmap(s = 1, doc) {
  const c = document.createElement('canvas')
  const { width, height } = pixelSize(s, doc)
  c.width = width
  c.height = height
  return c
}
const cache = new Map()
export function path(d) {
  if (!cache.has(d)) {
    if (cache.size > 700) cache.clear()
    cache.set(d, new Path2D(d))
  }
  return cache.get(d)
}

// A large traced layer can cycle through the entire string cache every
// frame. Keep a parsed path only as long as its paint is still in use.
const paintPaths = new WeakMap()
export function paintPath(paint) {
  const old = paintPaths.get(paint)
  if (old && old.d === paint.d) return old.path
  const outline = path(paint.d)
  paintPaths.set(paint, { d: paint.d, path: outline })
  return outline
}

// Clip in item coordinates. Intersect the complements one at a time so
// overlapping passes never toggle a previously erased area back on.
function clipCuts(ctx, item) {
  if (!item.hardCuts.length) return
  const screen = new Path2D()
  screen.rect(-1, -1, ctx.canvas.width + 2, ctx.canvas.height + 2)
  const inverse = ctx.getTransform().inverse()
  for (const d of item.hardCuts) {
    const outside = new Path2D(path(d))
    outside.addPath(screen, inverse)
    ctx.clip(outside, 'evenodd')
  }
}

const textures = new Map()
function pencil(ctx, color, grain, ink) {
  const key = color + ':' + grain + ':' + ink
  if (!textures.has(key)) {
    const tile = bitmap(1, { width: 32, height: 32 })
    const t = tile.getContext('2d')
    t.fillStyle = color
    for (const { d, alpha } of pencilTile(grain, ink)) {
      t.globalAlpha = alpha
      t.fill(path(d))
    }
    if (textures.size >= 32) textures.clear()
    textures.set(key, ctx.createPattern(tile, 'repeat'))
  }
  return textures.get(key)
}

function gradientFill(ctx, { color, gradient: { type, line, end, startAlpha = 1, endAlpha = 1 } }) {
  const [x, y, r] = line
  const fill =
    type === 'radial' ? ctx.createRadialGradient(x, y, 0, x, y, r) : ctx.createLinearGradient(...line)
  const alpha = (v) =>
    Math.round(255 * v)
      .toString(16)
      .padStart(2, '0')
  fill.addColorStop(0, color + alpha(startAlpha))
  fill.addColorStop(1, end + alpha(endAlpha))
  return fill
}

function drawPaint(ctx, view, p, layers) {
  const mark = (style) => {
    if (p.stroke) {
      ctx.strokeStyle = style
      ctx.lineWidth = p.width
      ctx.stroke(paintPath(p))
    } else {
      ctx.fillStyle = style
      ctx.fill(paintPath(p), p.rule)
      if (p.offset > 0) {
        ctx.strokeStyle = style
        ctx.lineWidth = p.offset * 2
        ctx.stroke(paintPath(p))
      }
    }
  }
  mark(
    p.gradient
      ? gradientFill(ctx, p)
      : view.texture && !p.stroke
        ? pencil(ctx, p.color, view.texture, view.ink)
        : p.color,
  )
  if (layers.length) {
    ctx.save()
    const alpha = ctx.globalAlpha
    for (const layer of layers) {
      ctx.globalAlpha = alpha * layer.strength
      if (layer.gaps) {
        ctx.globalCompositeOperation = 'destination-out'
        for (const gap of layer.gaps) {
          ctx.save()
          if (gap.clip) ctx.clip(path(gap.clip), 'evenodd')
          ctx.fillStyle = tilePattern(ctx, gap)
          ctx.fillRect(layer.x, layer.y, layer.w, layer.h)
          ctx.restore()
        }
        continue
      }
      if (layer.width) {
        ctx.save()
        ctx.clip(paintPath(p), p.rule)
        ctx.strokeStyle = layer.color
        ctx.lineWidth = layer.width
        ctx.stroke(paintPath(p))
        ctx.restore()
        continue
      }
      if (layer.stops) {
        const bands = ctx.createLinearGradient(...layer.line)
        for (const [offset, color, opacity] of layer.stops)
          bands.addColorStop(
            offset,
            color +
              Math.round(opacity * 255)
                .toString(16)
                .padStart(2, '0'),
          )
        mark(bands)
        continue
      }
      if (layer.clip) {
        ctx.save()
        ctx.clip(path(layer.clip), 'evenodd')
      }
      mark(tilePattern(ctx, layer))
      if (layer.clip) ctx.restore()
    }
    ctx.restore()
  }
}

function edgeMask(ctx, p) {
  const { outer, inner } = edgeBands(p)
  const shape = p.stroke && p.clip ? p.clip : p
  const outline = path(shape.d)
  const mask = bitmap(1, ctx.canvas)
  const g = mask.getContext('2d')
  g.setTransform(ctx.getTransform())
  g.lineCap = g.lineJoin = 'round'
  function bands(list) {
    for (const { width, opacity } of list) {
      g.globalAlpha = opacity
      g.lineWidth = width
      g.stroke(outline)
    }
  }
  bands(outer)
  if (p.stroke && !p.clip) return mask
  g.globalAlpha = 1
  g.fill(outline, shape.rule)
  if (outer.length) g.clip(outline, shape.rule)
  g.globalCompositeOperation = 'destination-out'
  bands(inner)
  return mask
}

// Composite pigment and grain together before applying the face alpha.
function compositePaint(ctx, view, p, layers) {
  const matrix = ctx.getTransform()
  let left = 0,
    top = 0,
    { width, height } = ctx.canvas
  // Only isolate the painted region for paper gaps. Snap to device pixels so
  // neighboring hatches keep the same pattern origin at every export scale.
  const reserve = layers.at(-1)
  if (reserve?.gaps) {
    const { a, b, c, d, e, f } = matrix
    const box = transformedBounds(reserve, a, b, c, d, e, f)
    left = Math.max(0, Math.floor(box.x) - 1)
    top = Math.max(0, Math.floor(box.y) - 1)
    width = Math.min(width, Math.ceil(box.x + box.w) + 1) - left
    height = Math.min(height, Math.ceil(box.y + box.h) + 1) - top
    if (width <= 0 || height <= 0) return
    matrix.e -= left
    matrix.f -= top
  }
  const tile = bitmap(1, { width, height })
  const g = tile.getContext('2d')
  g.setTransform(matrix)
  g.lineJoin = g.lineCap = 'round'
  const fade = p.gradient?.startAlpha < 1 || p.gradient?.endAlpha < 1
  drawPaint(
    g,
    view,
    fade ? { ...p, gradient: { ...p.gradient, startAlpha: 1, endAlpha: 1 } } : p,
    layers,
  )
  if (fade) {
    g.globalCompositeOperation = 'destination-in'
    const screen = new Path2D()
    screen.rect(-1, -1, tile.width + 2, tile.height + 2)
    const mask = new Path2D()
    mask.addPath(screen, g.getTransform().inverse())
    g.fillStyle = gradientFill(g, p)
    g.fill(mask)
  }
  if (p.fade || p.offset) {
    const mask = edgeMask(g, p)
    g.resetTransform()
    g.globalCompositeOperation = 'destination-in'
    g.drawImage(mask, 0, 0)
  }
  ctx.save()
  ctx.resetTransform()
  ctx.drawImage(tile, left, top)
  ctx.restore()
}

// A region and the main canvas use the same clipping, stroke caps and joins.
function drawContent(ctx, view, paints, board) {
  if (!view.geometry.d) return
  ctx.save()
  ctx.globalAlpha *= view.opacity ?? 1
  if (view.transform) ctx.transform(...view.transform)
  clipCuts(ctx, view.geometry)
  if (view.imageItem) {
    const item = view.imageItem
    const entry = rasterImage(item)
    if (entry.ready) ctx.drawImage(entry.image, 0, 0, item.rasterWidth, item.rasterHeight)
    ctx.restore()
    return
  }
  ctx.lineJoin = ctx.lineCap = 'round'
  for (const source of paintPasses(paints)) {
    const p = applyLooks(washPaint(source), board)
    const layers = paintLayers(p, board, view.transform, view.geometry, view.texture)
    const translucent = p.coatOpacity < 1
    if (p.clip || translucent) ctx.save()
    if (p.clip) ctx.clip(path(p.clip.d), p.clip.rule)
    if (translucent) ctx.globalAlpha *= p.coatOpacity
    if (
      layers.at(-1)?.gaps ||
      (ctx.globalAlpha < 1 && layers.length) ||
      p.fade ||
      p.offset ||
      (layers.length && (p.gradient?.startAlpha < 1 || p.gradient?.endAlpha < 1))
    )
      compositePaint(ctx, view, p, layers)
    else drawPaint(ctx, view, p, layers)
    if (p.clip || translucent) ctx.restore()
  }
  ctx.restore()
}

function applyCut(ctx, cut, operation) {
  if (cut.remaining === 1) return
  ctx.save()
  ctx.globalCompositeOperation = operation
  ctx.globalAlpha = 1 - cut.remaining
  if (cut.fade) {
    const mask = edgeMask(ctx, cut)
    ctx.resetTransform()
    ctx.drawImage(mask, 0, 0)
  } else {
    ctx.fillStyle = '#000'
    ctx.fill(path(cut.d), 'evenodd')
  }
  ctx.restore()
}

// Build the live mask once per pointer move, including symmetry copies.
export function previewCuts(ctx, strokes) {
  const mask = bitmap(1, ctx.canvas)
  const g = mask.getContext('2d')
  for (const stroke of strokes) {
    g.setTransform(ctx.getTransform())
    if (stroke.m) g.transform(...stroke.m)
    applyCut(g, { ...stroke.edge, d: stroke.d, rule: 'evenodd' }, 'source-over')
  }
  return { mask, tile: bitmap(1, ctx.canvas) }
}

// Isolate the item's paint passes so a cut never erases its neighbors.
export function drawView(ctx, view, paints = view.paints, board, preview) {
  const { softCuts } = view.geometry
  if (!softCuts.length && !preview) return drawContent(ctx, view, paints, board)
  const tile = preview?.tile ?? bitmap(1, ctx.canvas)
  const g = tile.getContext('2d')
  if (preview) {
    g.resetTransform()
    g.clearRect(0, 0, tile.width, tile.height)
  }
  g.setTransform(ctx.getTransform())
  drawContent(g, view, paints, board)
  if (view.transform) g.transform(...view.transform)
  for (const cut of softCuts) applyCut(g, cut, 'destination-out')
  if (preview) {
    g.save()
    g.resetTransform()
    g.globalCompositeOperation = 'destination-out'
    g.drawImage(preview.mask, 0, 0)
    g.restore()
  }
  ctx.save()
  ctx.resetTransform()
  ctx.drawImage(tile, 0, 0)
  ctx.restore()
}

export function drawItem(ctx, item, board) {
  drawView(ctx, evaluate(item), undefined, board)
}

// A live stroke changes every frame. Share one path across symmetry copies
// without filling the string cache with hundreds of obsolete outlines.
export function drawLiveStroke(ctx, items, board) {
  const d = items[0].d
  const outline = { d, path: new Path2D(d) }
  for (const item of items) {
    const view = evaluate(item)
    const paint = view.paints[0]
    if (paint?.d === d) paintPaths.set(paint, outline)
    drawView(ctx, view, view.paints, board)
  }
}
