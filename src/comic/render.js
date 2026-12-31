import { drawArt } from './art.js'
import { photoStyle } from './art-photo.js'
import { drawSpeech } from './speech.js'
import { tail, usedAssets } from './model.js'
import { prepareDrawing, drawingView } from './drawing.js'

const filtered = new WeakMap()
function styled(image, mode) {
  if (!mode || mode === 'original') return image
  let cache = filtered.get(image)
  if (!cache) {
    cache = new Map()
    filtered.set(image, cache)
  }
  if (!cache.has(mode)) cache.set(mode, photoStyle(image, mode))
  return cache.get(mode)
}

export async function decode(src) {
  if (typeof src !== 'string') return prepareDrawing(src)
  const image = new Image()
  image.src = src
  await image.decode()
  return image
}

export async function decodeAssets(book) {
  const entries = await Promise.all(
    Array.from(usedAssets(book), async (id) => [id, await decode(book.assets[id])]),
  )
  return new Map(entries)
}

export function framePath(p, radius) {
  const path = new Path2D()
  if (p.shape) {
    for (const [x, y] of p.shape) path.lineTo(x * p.w, y * p.h)
    path.closePath()
  } else path.roundRect(0, 0, p.w, p.h, radius)
  return path
}

const strokes = new WeakMap()
function strokePath({ points, w, h }) {
  const cached = strokes.get(points)
  if (cached?.w === w && cached.h === h) return cached.path
  const path = new Path2D()
  for (const [x, y] of points) path.lineTo(x * w, y * h)
  const [x, y] = points.at(-1)
  path.lineTo(x * w + 0.01, y * h)
  strokes.set(points, { w, h, path })
  return path
}

export function paintItem(ctx, item, images) {
  ctx.save()
  ctx.translate(item.x, item.y)
  if (item.flip && item.type !== 'background') {
    ctx.translate(item.w, 0)
    ctx.scale(-1, 1)
  }
  ctx.globalAlpha *= item.opacity ?? 1
  if (item.type === 'bubble' || item.type === 'sound') drawSpeech(ctx, item)
  else if (item.type === 'drawing') {
    ctx.drawImage(drawingView(images.get(item.asset), item, ctx), 0, 0, item.w, item.h)
  } else if (item.type === 'image') {
    if (item.blur) ctx.filter = 'blur(' + item.blur + 'px)'
    ctx.drawImage(styled(images.get(item.asset), item.photo), 0, 0, item.w, item.h)
  } else if (item.type === 'stroke') {
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.lineWidth = item.weight
    ctx.strokeStyle = item.color
    ctx.stroke(strokePath(item))
  } else drawArt(ctx, item)
  ctx.restore()
}

export function drawPage(canvas, book, index, images, scale = 1, visible = Infinity) {
  const page = book.pages[index]
  const width = Math.max(1, Math.round(book.width * scale))
  const height = Math.max(1, Math.round(page.height * scale))
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.save()
  ctx.setTransform(width / book.width, 0, 0, height / page.height, 0, 0)
  ctx.fillStyle = page.paper
  ctx.fillRect(0, 0, book.width, page.height)
  const over = []
  for (const p of page.panels) {
    ctx.save()
    ctx.translate(p.x, p.y)
    const outline = framePath(p, page.radius)
    ctx.save()
    ctx.clip(outline)
    if (p.background) paintItem(ctx, { ...p.background, x: 0, y: 0, w: p.w, h: p.h }, images)
    for (const i of p.items) {
      if (visible-- <= 0) break
      if (i.overflow) over.push([p, i])
      else paintItem(ctx, tail(i, p), images)
    }
    ctx.restore()
    if (page.border) {
      ctx.lineWidth = page.border
      ctx.lineJoin = 'round'
      ctx.strokeStyle = page.ink
      ctx.stroke(outline)
    }
    ctx.restore()
  }
  for (const [p, i] of over) {
    ctx.save()
    ctx.translate(p.x, p.y)
    paintItem(ctx, tail(i, p), images)
    ctx.restore()
  }
  const font = Math.max(12, Math.round(book.width * 0.021))
  ctx.fillStyle = page.ink
  ctx.font = '600 ' + font + 'px "Noto Sans KR Variable",sans-serif'
  ctx.textBaseline = 'middle'
  const y = page.height - Math.max(font * 0.72, page.margin / 2)
  if (book.signature) ctx.fillText(book.signature, Math.max(10, page.margin), y, book.width * 0.7)
  ctx.textAlign = 'right'
  if (book.numbers) ctx.fillText(String(index + 1), book.width - Math.max(10, page.margin), y)
  ctx.restore()
  return canvas
}
