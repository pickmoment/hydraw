import { nibShape } from '../watercolor/nib.js'

export function setBrushCursor(element, state, diameter) {
  const shape = state.tool === 'wash' && nibShape(state.wash)
  const { aspect = 1, angle = 0, radius = 50 } = shape || {}
  const { style } = element
  style.setProperty('--brush-size', diameter + 'px')
  style.setProperty('--brush-height', diameter * aspect + 'px')
  style.setProperty('--brush-angle', (shape ? angle + state.view.rotation : 0) + 'deg')
  style.setProperty('--brush-corner', radius + '%')
}
