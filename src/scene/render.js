import { processArt } from '../effects/index.js'
import { bitmap, drawItem, isBlob, pixelSize } from './canvas.js'

const tiles = new Map()
function paintLayer(doc, l, s, mask, keep) {
  // Only properties affecting the raster matter here. Raw pen samples and the
  // editable blob sources have already been converted to each item's path.
  const key =
    keep &&
    l.items.map((i) => [i.d, i.fill, i.stroke, i.width, i.rule, i.m, i.erase].join('|')).join(';')
  const { width, height } = doc
  const old = keep && tiles.get(l.id)
  const reusable = old && old.width === width && old.height === height && old.scale === s
  if (reusable && old.key === key) return old.canvas
  const c = reusable ? old.canvas : bitmap(s, doc),
    ctx = c.getContext('2d')
  ctx.resetTransform()
  ctx.clearRect(0, 0, c.width, c.height)
  // The rounded backing dimensions can differ from the requested scale by
  // a fraction of a pixel. Fit each axis exactly, including small previews.
  ctx.setTransform(c.width / width, 0, 0, c.height / height, 0, 0)
  for (const item of l.items) drawItem(ctx, item, mask)
  if (keep) tiles.set(l.id, { key, scale: s, width, height, canvas: c })
  return c
}
// A solid ink mask alone would block taps inside blobs. Keep a second plane
// of object IDs so either side of a silhouette can be filled independently.
function blobMap(sources, doc) {
  const { width, height } = doc
  const owners = [null]
  let composite, layer
  for (const source of sources) {
    if (!source.items.some(isBlob)) continue
    composite ??= bitmap(1, doc).getContext('2d')
    layer ??= bitmap(1, doc).getContext('2d')
    layer.clearRect(0, 0, width, height)
    for (const item of source.items) {
      if (item.erase) drawItem(layer, item)
      else if (isBlob(item)) {
        const label = owners.push(item) - 1
        // Reuse the final path, including cutouts, transform and winding.
        drawItem(layer, { ...item, stroke: 'none', fill: '#' + label.toString(16).padStart(6, '0') })
      }
    }
    composite.drawImage(layer.canvas, 0, 0)
  }
  if (!composite) return { labels: null, owners }
  const data = composite.getImageData(0, 0, width, height).data
  const labels = new Uint32Array(width * height)
  for (let i = 0; i < labels.length; ++i) {
    const j = i * 4
    if (data[j + 3] >= 128) labels[i] = (data[j] << 16) | (data[j + 1] << 8) | data[j + 2]
  }
  return { labels, owners }
}

export function mask(sources, doc) {
  const lines = bitmap(1, doc)
  const { width, height } = lines
  const ctx = lines.getContext('2d')
  for (const l of sources) if (l.items.length) ctx.drawImage(paintLayer(doc, l, 1, true, false), 0, 0)
  const { data } = ctx.getImageData(0, 0, width, height)
  return { width, height, data, ...blobMap(sources, doc) }
}
export function render(doc, target, { s = 1, fast = false, keep = false, transparent = false } = {}) {
  const { width: w, height: h } = pixelSize(s, doc)
  if (target.width !== w || target.height !== h) {
    target.width = w
    target.height = h
  }
  const ctx = target.getContext('2d')
  ctx.clearRect(0, 0, w, h)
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
    let canvas = paintLayer(doc, l, s, false, keep)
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
