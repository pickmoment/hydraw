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
export const colored = (v) => v && v !== 'none'
export const isBlob = (item) => !!(item.balls || item.blobOutline)
export function drawItem(ctx, i, mask = false) {
  if (!i.d) return
  ctx.save()
  if (i.m) ctx.transform(...i.m)
  ctx.lineJoin = ctx.lineCap = 'round'
  const shape = path(i.d)
  if (i.erase) ctx.globalCompositeOperation = 'destination-out'
  if (colored(i.fill) && (!mask || i.points || i.erase)) {
    ctx.fillStyle = i.fill
    ctx.fill(shape, i.rule || 'nonzero')
  }
  if (colored(i.stroke) && i.width > 0) {
    ctx.strokeStyle = i.stroke
    ctx.lineWidth = i.width
    ctx.stroke(shape)
  }
  ctx.restore()
}
