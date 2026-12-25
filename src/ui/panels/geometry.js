import { frame, selectedItems } from '../../scene/selection.js'
import { matrix, values } from '../../scene/model.js'

const labels = { X: '가로 위치', Y: '세로 위치', W: '너비', H: '높이' }
const round = (value) => Math.round(value * 100) / 100

function dimensions(items) {
  const [a, , b] = frame(items)
  return { X: a.x, Y: a.y, W: b.x - a.x, H: b.y - a.y }
}

export function geometryFields(items, editable) {
  const fields = Object.entries(dimensions(items)).map(([key, value]) => {
    const size = key === 'W' || key === 'H'
    const enabled = editable && (!size || value > 0)
    return `<label title="${labels[key]} (px)"><small>${key}</small>
      <input type="number" aria-label="선택 영역 ${labels[key]}" data-geometry="${key}" step="any"
        ${size ? 'min="0.01"' : ''} value="${round(value)}" ${enabled ? '' : 'disabled'}></label>`
  })
  return `<div class="geometry">${fields.join('')}</div>`
}

// Use the same canvas-space bounds as the selection handles. Pre-multiply
// each local matrix so rotated items and group spacing follow the same edit.
function changeBounds(items, box, key, value) {
  const { X, Y, W, H } = box
  const transform = new DOMMatrix()
    .translate(key === 'X' ? value : X, key === 'Y' ? value : Y)
    .scale(key === 'W' ? value / W : 1, key === 'H' ? value / H : 1)
    .translate(-X, -Y)
  const matrices = items.map((item) => values(transform.multiply(matrix(item))))
  if (!matrices.every((m) => m.every(Number.isFinite))) return false
  items.forEach((item, i) => (item.m = matrices[i]))
  return true
}

export function bindGeometry(panel, { state, commit, notify }) {
  for (const field of panel.querySelectorAll('[data-geometry]:enabled')) {
    field.onfocus = () => field.select()
    field.onkeydown = (event) => {
      if (!['Enter', 'Escape'].includes(event.key)) return
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') field.value = field.defaultValue
      field.blur()
    }
    field.onchange = () => {
      const items = selectedItems(state)
      if (!items.length || state.mode !== 'move' || state.dividerSelection.length) return
      const box = dimensions(items)
      const key = field.dataset.geometry
      const value = field.valueAsNumber
      if (value === round(box[key])) return
      if (!field.validity.valid || !Number.isFinite(value) || !changeBounds(items, box, key, value)) {
        field.value = round(box[key])
        notify('위치와 크기를 확인하세요. 너비와 높이는 0.01px 이상이어야 해요.')
        return
      }
      commit()
      // Preserve focus order when the user tabs between fields.
      const next = dimensions(items)
      for (const input of panel.querySelectorAll('[data-geometry]'))
        input.defaultValue = input.value = round(next[input.dataset.geometry])
    }
  }
}
