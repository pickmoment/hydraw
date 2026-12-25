import { drawItem } from '../../scene/index.js'
import { pendingImages } from '../../scene/raster.js'
import { styledBoard } from '../../effects/materials.js'

const previews = new WeakMap()
export function drawLayerPreviews(panel, doc, frame) {
  const surface = styledBoard(doc)
  const board = JSON.stringify(styledBoard(frame))
  const clear = panel.querySelector('.layer-clear')
  panel.querySelectorAll('.layerRow canvas').forEach((c, j) => {
    const index = doc.layers.length - 1 - j
    const layer = doc.layers[index]
    const items = layer.items
    const before = previews.get(layer)
    const next = frame.layers[index]
    if (clear && c.closest('.current'))
      clear.disabled = next.locked || (!items.length && !next.dividers?.length)
    if (
      before &&
      before.width === frame.width &&
      before.height === frame.height &&
      before.board === board &&
      before.layer.id === next.id &&
      before.layer.dividers?.length === next.dividers?.length &&
      !next.dividers?.some((d, i) => before.layer.dividers[i] !== d) &&
      before.layer.items.length === next.items.length &&
      before.layer.items.every((id, i) => id === next.items[i])
    ) {
      // A rebuilt list can reuse the thumbnail while visibility, lock or order changes.
      if (before.canvas !== c) c.replaceWith(before.canvas)
      return
    }
    const preview = { width: frame.width, height: frame.height, board, layer: next, canvas: c }
    previews.set(layer, preview)
    c.width = 120
    c.height = 90
    const ctx = c.getContext('2d')
    const s = Math.min(c.width / doc.width, c.height / doc.height)
    ctx.translate((c.width - doc.width * s) / 2, (c.height - doc.height * s) / 2)
    ctx.scale(s, s)
    ctx.beginPath()
    ctx.rect(0, 0, doc.width, doc.height)
    ctx.clip()
    const paint = () => {
      ctx.clearRect(0, 0, doc.width, doc.height)
      for (const item of items) drawItem(ctx, item, surface)
      ctx.strokeStyle = '#089bd9'
      ctx.lineWidth = 1.6 / s
      for (const d of next.dividers ?? []) ctx.stroke(new Path2D(d))
    }
    paint()
    const waiting = pendingImages(items)
    if (waiting.length)
      Promise.all(waiting).then(() => {
        if (previews.get(layer) === preview) paint()
      })
  })
}
