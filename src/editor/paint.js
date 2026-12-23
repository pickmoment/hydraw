import { render } from '../scene/index.js'
import { maxSide } from '../shared/dimensions.js'
export function createPainter(state, art) {
  let scheduled, slow, latestFast
  function paint(fast = false) {
    latestFast = fast
    if (scheduled) return
    scheduled = requestAnimationFrame(() => {
      scheduled = null
      const { width, height } = state.doc
      // Bound preview textures independently of the full-resolution PNG.
      const s = Math.min(
        2,
        maxSide / Math.max(width, height),
        Math.sqrt(4500000 / (width * height)),
        Math.max(1, Math.ceil(state.view.s * devicePixelRatio * 2) / 2),
      )
      const doc = state.editingTextId
        ? {
            ...state.doc,
            layers: state.doc.layers.map((l) => ({
              ...l,
              items: l.items.filter((i) => i.id !== state.editingTextId),
            })),
          }
        : state.doc
      render(doc, art, { s, keep: true, fast: latestFast, eraser: state.eraserPreview })
      clearTimeout(slow)
      if (latestFast) slow = setTimeout(() => paint(), 180)
    })
  }

  return paint
}
