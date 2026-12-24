import { evaluate } from './object.js'
import { rasterImage } from './raster.js'
import { pencilTile, fillTiles } from './pencil.js'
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

// Clip in item coordinates. Intersect the complements one at a time so
// overlapping passes never toggle a previously erased area back on.
function clipCuts(ctx, item) {
  if (!item.cuts?.length) return
  const screen = new Path2D()
  screen.rect(-1, -1, ctx.canvas.width + 2, ctx.canvas.height + 2)
  const inverse = ctx.getTransform().inverse()
  for (const d of item.cuts) {
    const outside = new Path2D(path(d))
    outside.addPath(screen, inverse)
    ctx.clip(outside, 'evenodd')
  }
}

const textures = new Map()
function pencil(ctx, color, grain) {
  const key = color + ':' + grain
  if (!textures.has(key)) {
    const tile = bitmap(1, { width: 32, height: 32 })
    const t = tile.getContext('2d')
    t.fillStyle = color
    for (const { d, alpha } of pencilTile(grain)) {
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

function fillPattern(ctx, name) {
  if (!textures.has(name)) {
    const tile = bitmap(1, { width: 32, height: 32 })
    const t = tile.getContext('2d')
    for (const { d, color, alpha } of fillTiles[name]) {
      t.fillStyle = color
      t.globalAlpha = alpha
      t.fill(path(d))
    }
    textures.set(name, ctx.createPattern(tile, 'repeat'))
  }
  return textures.get(name)
}

function drawPaint(ctx, view, p) {
  const mark = (style) => {
    if (p.stroke) {
      ctx.strokeStyle = style
      ctx.lineWidth = p.width
      ctx.stroke(path(p.d))
    } else {
      ctx.fillStyle = style
      ctx.fill(path(p.d), p.rule)
    }
  }
  mark(
    p.gradient
      ? gradientFill(ctx, p)
      : view.texture && !p.stroke
        ? pencil(ctx, p.color, view.texture)
        : p.color,
  )
  if (p.pattern) {
    ctx.save()
    ctx.globalAlpha *= p.strength
    mark(fillPattern(ctx, p.pattern))
    ctx.restore()
  }
}

// Composite the texture within a translucent gradient before layering it
// over artwork. Otherwise dots would remain visible at the transparent end.
function texturedGradient(ctx, view, p) {
  const tile = bitmap(1, ctx.canvas)
  const g = tile.getContext('2d')
  g.setTransform(ctx.getTransform())
  g.lineJoin = g.lineCap = 'round'
  drawPaint(g, view, { ...p, pattern: null })
  g.globalCompositeOperation = 'source-atop'
  g.globalAlpha = p.strength
  g.fillStyle = fillPattern(g, p.pattern)
  const inverse = g.getTransform().inverse()
  const area = new Path2D()
  area.rect(0, 0, tile.width, tile.height)
  const local = new Path2D()
  local.addPath(area, inverse)
  g.fill(local)
  ctx.save()
  ctx.resetTransform()
  ctx.drawImage(tile, 0, 0)
  ctx.restore()
}

// A region and the main canvas use the same clipping, stroke caps and joins.
export function drawView(ctx, view, paints = view.paints) {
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
  for (const p of paints) {
    if (p.clip) {
      ctx.save()
      ctx.clip(path(p.clip.d), p.clip.rule)
    }
    if (p.pattern && (p.gradient?.startAlpha < 1 || p.gradient?.endAlpha < 1))
      texturedGradient(ctx, view, p)
    else drawPaint(ctx, view, p)
    if (p.clip) ctx.restore()
  }
  ctx.restore()
}

export function drawItem(ctx, item) {
  drawView(ctx, evaluate(item))
}
