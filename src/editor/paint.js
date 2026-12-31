import { render } from '../scene/index.js'
import { maxSide } from '../shared/dimensions.js'
export function createPainter(state, art) {
  let scheduled
  function paint(stroke) {
    // Only consecutive moves of the same stroke leave the rest of the scene
    // unchanged. An ordinary repaint (including zoom or layer edits) invalidates it.
    if (state.penPreview && stroke !== state.penPreview) state.penPreview.settled = null
    if (scheduled) return
    scheduled = requestAnimationFrame(() => {
      scheduled = null
      // Keep all device samples, but build at most one live outline per frame.
      const { penPreview: pen, eraserPreview: eraser } = state
      const stroke = pen ?? eraser
      if (stroke?.update) {
        stroke.update()
        stroke.update = null
      }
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
      const preview = state.washPreview?.(doc) ?? doc
      render(preview, art, { s, keep: true, eraser, pen })
      state.animation?.paintOutside(preview, state.view)
    })
  }

  return paint
}
