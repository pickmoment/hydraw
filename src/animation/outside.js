import { render } from '../scene/render.js'
import { visiblePaintLayers } from '../scene/hierarchy.js'
import { values } from '../scene/model.js'
import { itemBounds } from './node-motion.js'

// Paint the workspace behind the opaque paper. Its size follows the viewport,
// never the distance of an item from the canvas. Export still uses the paper.
export function createOutside() {
  const paper = document.querySelector('#paper')
  const stage = paper.parentElement
  const canvas = document.createElement('canvas')
  canvas.id = 'animation-outside'
  canvas.ariaHidden = 'true'
  paper.before(canvas)
  function paint(doc, view) {
    const { width, height } = doc
    const s = view.s
    const w = stage.clientWidth,
      h = stage.clientHeight
    if (!s || !w || !h) return
    const origin = new DOMMatrix().translate(view.x / s, view.y / s)
    if (view.rotation)
      origin
        .translateSelf(width / 2, height / 2)
        .rotateSelf(view.rotation)
        .translateSelf(-width / 2, -height / 2)
    let any = false
    const layers = doc.layers.map((layer) => {
      const items = []
      if (layer.visible && layer.opacity)
        for (const item of layer.items) {
          const box = itemBounds(item)
          if (box.x >= 0 && box.y >= 0 && box.x + box.w <= width && box.y + box.h <= height) continue
          const m = item.m ? origin.multiply(new DOMMatrix(item.m)) : origin
          items.push({ ...item, m: values(m) })
          any = true
        }
      return { ...layer, items }
    })
    canvas.hidden = !any
    if (!any) return
    render({ ...doc, width: w / s, height: h / s, board: undefined, layers }, canvas, {
      s: s * Math.min(devicePixelRatio, 2, Math.sqrt(4000000 / (w * h))),
      transparent: true,
    })
  }
  return { paint, remove: () => canvas.remove() }
}

export function drawingExtent(doc) {
  const points = [
    { x: 0, y: 0 },
    { x: doc.width, y: doc.height },
  ]
  for (const layer of visiblePaintLayers(doc.layers)) {
    for (const item of layer.items) {
      const { x, y, w, h } = itemBounds(item)
      points.push({ x, y }, { x: x + w, y: y + h })
    }
  }
  return points
}
