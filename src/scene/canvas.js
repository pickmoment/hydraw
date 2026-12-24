import { evaluate } from './object.js'
import { rasterImage } from './raster.js'
import { pencilTile } from './pencil.js'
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

function gradientFill(ctx, { color, gradient: { type, line, end } }) {
  const [x, y, r] = line
  const fill =
    type === 'radial' ? ctx.createRadialGradient(x, y, 0, x, y, r) : ctx.createLinearGradient(...line)
  fill.addColorStop(0, color)
  fill.addColorStop(1, end)
  return fill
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
    if (p.stroke) {
      ctx.strokeStyle = p.color
      ctx.lineWidth = p.width
      ctx.stroke(path(p.d))
    } else {
      ctx.fillStyle = p.gradient
        ? gradientFill(ctx, p)
        : view.texture
          ? pencil(ctx, p.color, view.texture)
          : p.color
      ctx.fill(path(p.d), p.rule)
    }
    if (p.clip) ctx.restore()
  }
  ctx.restore()
}

export function drawItem(ctx, item) {
  drawView(ctx, evaluate(item))
}
