import { processArt } from '../effects/index.js'
import { bitmap, drawView, drawItem, pixelSize } from './canvas.js'
import { evaluate } from './object.js'
import { pendingImages } from './raster.js'

const tiles = new Map()
const pending = new WeakMap()
function paintLayer(doc, l, s, keep, preview) {
  const views = l.items.map(evaluate)
  const { width, height } = doc
  const old = keep && tiles.get(l.id)
  const reusable = old && old.width === width && old.height === height && old.scale === s
  if (
    reusable &&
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
  for (const view of views) drawView(ctx, view)
  if (preview) {
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    for (const stroke of preview) drawItem(ctx, stroke)
    ctx.restore()
  }
  if (keep) tiles.set(l.id, { views: preview ? null : views, scale: s, width, height, canvas: c })
  return c
}
export function render(
  doc,
  target,
  { s = 1, fast = false, keep = false, transparent = false, eraser } = {},
) {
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
      if (pending.get(target) === waiting) render(doc, target, { s, fast, keep, transparent, eraser })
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
  const post = !fast && (doc.style.preset !== 'none' || doc.style.shade || doc.style.highlight)
  const ls = []
  if (!transparent) {
    const bg = post ? bitmap(s, doc) : target,
      b = bg.getContext('2d')
    b.fillStyle = doc.bg
    b.fillRect(0, 0, w, h)
    if (post) ls.push({ canvas: bg, opacity: 1, blend: 'normal' })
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
    if (post) ls.push({ canvas, opacity: l.opacity, blend: l.blend, background: false })
    else {
      ctx.save()
      ctx.globalAlpha = l.opacity
      ctx.globalCompositeOperation = l.blend === 'normal' ? 'source-over' : l.blend
      ctx.drawImage(canvas, 0, 0)
      ctx.restore()
    }
  }
  if (post && ls.length) ctx.drawImage(processArt(ls, doc.style, s), 0, 0)
  return target
}
