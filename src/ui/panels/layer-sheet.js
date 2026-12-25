import { icon } from '../icons.js'
import { moveLayer } from './layer-operations.js'
import { drawLayerPreviews } from './layer-previews.js'

function bindLayersPanel(context, selection, change) {
  const { panel, state, getFrame } = context
  drawLayerPreviews(panel, state.doc, getFrame())
  const list = panel.querySelector('.layer-list')
  const doc = state.doc
  let drag

  const move = (source, target, above) => {
    const layers = doc.layers.slice()
    if (!moveLayer(layers, source.dataset.layerId, target.dataset.layerId, above, selection)) return
    change(() => {
      doc.layers = layers
    })
  }
  list.onkeydown = (event) => {
    if (!event.target.closest('.layer-grip, .grow') || !['ArrowUp', 'ArrowDown'].includes(event.key))
      return
    const source = event.target.closest('.layerRow')
    const above = event.key === 'ArrowUp'
    const target = above ? source.previousElementSibling : source.nextElementSibling
    event.preventDefault()
    event.stopPropagation()
    if (!target) return
    if (event.target.closest('.grow')) {
      target.querySelector('.grow').focus()
      return
    }
    move(source, target, above)
    panel.querySelector(`[data-layer-id="${CSS.escape(source.dataset.layerId)}"] .layer-grip`)?.focus()
  }
  list.onpointerdown = (event) => {
    const grip = event.target.closest('.layer-grip')
    if (!grip || event.button !== 0 || drag) return
    drag = { id: event.pointerId, source: grip.closest('.layerRow'), start: event.clientY }
    list.setPointerCapture(event.pointerId)
  }
  function dropTarget(x, y) {
    drag.target?.classList.remove('layer-drop-above', 'layer-drop-below')
    const target = document.elementFromPoint(x, y)?.closest('.layerRow')
    drag.target = target && list.contains(target) && target !== drag.source ? target : null
    if (!drag.target) return
    const { top, height } = target.getBoundingClientRect()
    drag.above = y < top + height / 2
    target.classList.add(drag.above ? 'layer-drop-above' : 'layer-drop-below')
  }
  function scrollDrag() {
    if (!list.isConnected) return
    const { top, bottom } = panel.getBoundingClientRect()
    const { x, y } = drag
    if (y >= top && y <= bottom) {
      const before = panel.scrollTop
      if (y - top < 24) panel.scrollTop -= 7
      else if (bottom - y < 24) panel.scrollTop += 7
      if (panel.scrollTop !== before) dropTarget(x, y)
    }
    drag.frame = requestAnimationFrame(scrollDrag)
  }
  list.onpointermove = (event) => {
    if (drag?.id !== event.pointerId) return
    if (!drag.frame && Math.abs(event.clientY - drag.start) < 4) return
    drag.x = event.clientX
    drag.y = event.clientY
    if (!drag.frame) {
      drag.source.classList.add('layer-dragging')
      drag.frame = requestAnimationFrame(scrollDrag)
    }
    dropTarget(drag.x, drag.y)
  }
  const finish = (event) => {
    if (drag?.id !== event.pointerId) return
    const { source, target, above, frame } = drag
    cancelAnimationFrame(frame)
    drag = null
    source.classList.remove('layer-dragging')
    target?.classList.remove('layer-drop-above', 'layer-drop-below')
    if (target && event.type === 'pointerup') move(source, target, above)
  }
  list.onpointerup = list.onpointercancel = list.onlostpointercapture = finish
}

export function mountLayerSheet(context, selection, change) {
  const { panel, close, activeLayer, state } = context
  bindLayersPanel(context, selection, change)
  const heading = panel.querySelector('.heading')
  const toggle = heading.querySelector('.sheet-toggle')
  const current = panel.querySelector('.layerRow.current')
  const layer = activeLayer()
  const count = state.doc.layers.length
  heading.querySelector('h2').textContent = count === 1 ? '레이어' : `${layer.name} · 총 ${count}개`
  function reveal() {
    requestAnimationFrame(() => {
      if (current.isConnected) current.scrollIntoView({ block: 'nearest' })
    })
  }
  function resize(full) {
    panel.dataset.sheet = full ? 'full' : 'half'
    toggle.title = full ? '레이어 패널 줄이기' : '레이어 패널 전체 펼치기'
    toggle.setAttribute('aria-label', toggle.title)
    toggle.setAttribute('aria-expanded', full)
    toggle.innerHTML = icon(full ? 'Minimize2' : 'Maximize2', 17)
  }
  resize(panel.dataset.sheet === 'full')
  if (panel.dataset.currentLayer !== layer.id) reveal()
  panel.dataset.currentLayer = layer.id
  toggle.onclick = () => {
    resize(panel.dataset.sheet !== 'full')
    reveal()
  }
  let drag
  heading.onpointerdown = (e) => {
    if (toggle.offsetWidth === 0 || e.button !== 0 || e.target.closest('button') || drag) return
    drag = { id: e.pointerId, y: e.clientY }
    heading.setPointerCapture(e.pointerId)
  }
  heading.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return
    panel.style.translate = '0 ' + Math.max(0, e.clientY - drag.y) + 'px'
  }
  heading.onpointerup =
    heading.onlostpointercapture =
    heading.onpointercancel =
      (e) => {
        if (drag?.id !== e.pointerId) return
        panel.style.translate = ''
        const distance = e.clientY - drag.y
        drag = null
        if (e.type !== 'pointerup') return
        if (distance > 48) close()
        else if (distance < -32) {
          resize(true)
          reveal()
        }
      }
}
