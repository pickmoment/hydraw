import { local } from './model.js'
import { bitmap, path, paintPath } from './canvas.js'
import { evaluate } from './object.js'
import { geometry } from './geometry.js'
import { rasterImage } from './raster.js'
import { clippingBaseBelow, layerEditable, layerVisible } from './hierarchy.js'

export const bounds = (item) => geometry(item).bounds

// Hit testing walks the same local paints as the renderer, topmost first.
// The exact paint index allows fill to reuse the hit without guessing its channel.
let scratch
function pick(i, q, margin, textBox) {
  const view = evaluate(i)
  const { x, y } = q
  if (i.wash) {
    if (x < 0 || y < 0 || x >= i.rasterWidth || y >= i.rasterHeight) return
    const entry = rasterImage(i)
    if (!entry.ready) return
    // The square is only a storage boundary. Transparent paper should let
    // the pointer reach the drawing underneath it.
    scratch.clearRect(0, 0, 1, 1)
    scratch.drawImage(entry.image, Math.floor(x), Math.floor(y), 1, 1, 0, 0, 1, 1)
    if (!scratch.getImageData(0, 0, 1, 1).data[3]) return
  }
  const inside = (shape) => scratch.isPointInPath(paintPath(shape), x, y, shape.rule)
  if (view.geometry.hardCuts.some((d) => scratch.isPointInPath(path(d), x, y, 'evenodd'))) return
  // The fringe and any partially erased center are still selectable.
  for (const cut of view.geometry.softCuts) {
    if (cut.remaining || !inside(cut)) continue
    scratch.lineWidth = 2 * cut.fade
    if (!scratch.isPointInStroke(path(cut.d), x, y)) return
  }
  for (let n = view.paints.length - 1; n >= 0; n--) {
    const paint = view.paints[n]
    if (paint.clip && !inside(paint.clip)) continue
    if (paint.stroke) {
      scratch.lineWidth = paint.width + 2 * margin
      if (!scratch.isPointInStroke(paintPath(paint), x, y)) continue
    } else if (!inside(paint)) continue
    return { view, paint, n, q }
  }
  if (
    textBox &&
    i.text &&
    !view.geometry.cuts.length &&
    x >= 0 &&
    y >= 0 &&
    x <= i.text.width &&
    y <= i.text.height
  )
    return { view, q }
}

export function hit(doc, p, only, includeLocked = false, margin = 4, textBox = false) {
  if (!scratch) {
    scratch = bitmap(1, { width: 1, height: 1 }).getContext('2d')
    scratch.lineJoin = scratch.lineCap = 'round'
  }
  for (let index = doc.layers.length - 1; index >= 0; index--) {
    const l = doc.layers[index]
    if (only && only !== l.id) continue
    if (!(includeLocked ? layerVisible(l) : layerEditable(l))) continue
    if (l.clip) {
      const base = clippingBaseBelow(doc.layers, index)
      if (!base || !hit(doc, p, base.id, true, 0)) continue
    }
    for (let k = l.items.length - 1; k >= 0; k--) {
      const i = l.items[k]
      const target = pick(i, local(i, p), margin, textBox)
      if (target) return { l, i, ...target }
    }
  }
}
