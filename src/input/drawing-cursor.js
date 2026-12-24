import { penOutline } from '../geometry/pen.js'
import { penPresets } from '../geometry/pen-style.js'
import { grainPattern } from '../scene/pencil.js'
import { escape as esc } from '../shared/escape.js'
import { icon } from '../ui/icons.js'

const pointerSize = 22

export function createDrawingCursor({ state, stage, art, coords, blobPreview, isDrawing, suspended }) {
  const cursor = stage.querySelector('#pen-cursor')
  const [tip, penIcon, label] = cursor.children
  const [name, width] = label.children
  const [defs, stamp] = tip.children
  const [outline, ink] = stamp.children
  penIcon.innerHTML = icon('Pencil', pointerSize)
  let pointer, lastTip, lastSize, lastStyle, lastZoom, lastColor, lastOpacity, lastGrain, pattern, bounds

  function show(visible, drawing = false) {
    if (cursor.hidden === visible) cursor.hidden = !visible
    art.classList.toggle('pen-cursor-visible', visible)
    stage.classList.toggle('pen-cursor-drawing', drawing)
    cursor.classList.toggle('drawing', drawing)
  }

  function clear() {
    pointer = null
    show(false)
  }

  function updatePen(zoom, drawing) {
    const pen = state.pen
    const style = pen.penStyle
    if (pen.tip !== lastTip) {
      name.textContent = penPresets[pen.tip].label
      lastTip = pen.tip
    }
    if (pen.size !== lastSize || style !== lastStyle) {
      const d = penOutline({ ...pen, spine: 'M0 0' })
      outline.setAttribute('d', d)
      ink.setAttribute('d', d)
      bounds = ink.getBBox()
      width.textContent = `${pen.size} px`
      lastSize = pen.size
      lastStyle = style
    }
    if (zoom !== lastZoom) {
      stamp.setAttribute('transform', `scale(${zoom})`)
      lastZoom = zoom
    }
    if (state.color !== lastColor || style.grain !== lastGrain) {
      defs.innerHTML = style.grain ? grainPattern('pen-cursor-grain', esc(state.color), style.grain) : ''
      pattern = defs.firstElementChild
      ink.setAttribute('fill', pattern ? 'url(#pen-cursor-grain)' : state.color)
      lastColor = state.color
      lastGrain = style.grain
    }
    if (pen.opacity !== lastOpacity) {
      ink.setAttribute('fill-opacity', pen.opacity)
      lastOpacity = pen.opacity
    }
    if (pattern && !drawing) {
      const p = coords(pointer)
      pattern.setAttribute('patternTransform', `translate(${-p.x} ${-p.y})`)
    }
    return bounds
  }

  function update(checkTarget = true) {
    if (!pointer || state.sketching || (state.tool !== 'pen' && state.tool !== 'blob') || suspended()) {
      show(false)
      return
    }
    const { clientX: x, clientY: y } = pointer
    const drawing = isDrawing()
    if (!drawing && checkTarget && document.elementFromPoint(x, y) !== art) return clear()

    const blob = state.tool === 'blob'
    const zoom = state.view.s
    show(true, drawing)
    cursor.classList.toggle('blob-tool', blob)
    const box = blob ? blobPreview.bounds : updatePen(zoom, drawing)
    const vertical = box ? Math.max(-box.y, box.y + box.height) : state.blob / 2

    const dx = blob ? 5 : (box.width * zoom) / 2 + 5
    const dy = vertical * zoom + 5
    const labelX = Math.max(14, dx)
    const labelY = Math.max(14, dy)
    const labelLeft = x + labelX + 138 > state.view.right
    const labelAbove = y + labelY + 32 > window.innerHeight
    const iconAbove = y - dy - pointerSize > stage.offsetTop
    const roomLeft = x - dx - pointerSize > 0
    const roomRight = x + dx + pointerSize < state.view.right
    const iconLeft = roomLeft && (!roomRight || (!blob && iconAbove === labelAbove && !labelLeft))
    const sx = iconLeft ? -1 : 1
    const sy = iconAbove ? -1 : 1
    // The pencil asset points to (2, 22) in its 24px view box.
    const nib = pointerSize / 12
    penIcon.style.transform = `translate(${sx * dx}px, ${sy * dy}px) scale(${sx}, ${-sy}) translate(${-nib}px, ${nib - pointerSize}px)`
    const shareCorner = iconLeft === labelLeft && iconAbove === labelAbove
    cursor.style.setProperty('--pen-label-x', `${labelX}px`)
    cursor.style.setProperty('--pen-label-y', `${labelY + (shareCorner ? pointerSize : 0)}px`)
    cursor.style.transform = `translate(${x}px, ${y}px)`
    cursor.classList.toggle('left', labelLeft)
    cursor.classList.toggle('above', labelAbove)
  }

  function track(e) {
    if (e.pointerType === 'touch') return clear()
    pointer = { clientX: e.clientX, clientY: e.clientY }
    update(false)
  }

  function move(e) {
    if (!isDrawing() && (e.target !== art || e.buttons)) return clear()
    track(e)
  }

  function start(e) {
    if (isDrawing()) track(e)
    else clear()
  }

  function resume(e) {
    if (document.elementFromPoint(e.clientX, e.clientY) === art) track(e)
    else clear()
  }

  art.addEventListener('pointerenter', move)
  art.addEventListener('pointerleave', () => {
    if (!isDrawing()) clear()
  })
  stage.addEventListener('pointermove', move)
  stage.addEventListener('pointercancel', clear)
  window.addEventListener('blur', clear)
  return { update, start, resume }
}
