import { mixPigments } from './pigment.js'

// Keep the painted tray between inspector redraws, separate from the drawing's undo stack.
const trays = new WeakMap()
const width = 336
const height = 104
const rgb = (hex) =>
  hex
    .slice(1)
    .match(/../g)
    .map((pair) => parseInt(pair, 16))
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

export function clearTray(wash) {
  trays.delete(wash)
}

export function mixingTray(wash, controls, load) {
  if (!trays.has(wash)) trays.set(wash, new ImageData(width, height))
  const tray = trays.get(wash)
  function sample(x, y) {
    const i = (y * width + x) * 4
    return tray.data[i + 3] > 45 ? Array.from(tray.data.subarray(i, i + 3)) : null
  }

  // Paint is picked up from the center of the brush as it travels. Vary the
  // deposition across the footprint so the edges retain intermediate shades.
  function dab(x, y, brush) {
    const radius = wash.tip === 'tube' ? Math.round(6 + wash.load * 28) : 24
    const pixels = tray.data
    const base = sample(x, y)
    if (base) brush = mixPigments(brush, base, 0.42)
    for (let v = Math.max(0, y - radius); v < Math.min(height, y + radius); v++) {
      for (let u = Math.max(0, x - radius); u < Math.min(width, x + radius); u++) {
        const d = ((u - x) ** 2 + (v - y) ** 2) / radius ** 2
        if (d >= 1) continue
        const i = (v * width + u) * 4
        const coverage = Math.min(1, (1 - d) * 1.8)
        const alpha = pixels[i + 3] / 255
        const ratio = coverage / (coverage + 2 * alpha)
        const color = alpha
          ? mixPigments([pixels[i], pixels[i + 1], pixels[i + 2]], brush, ratio)
          : brush
        pixels.set(color, i)
        pixels[i + 3] += (1 - alpha) * coverage * 255
      }
    }
    return brush
  }
  function bind(canvas) {
    const ctx = canvas.getContext('2d')
    canvas.removeAttribute('aria-hidden')
    canvas.setAttribute('aria-label', '혼색판')
    canvas.setAttribute('aria-description', '방향키로 이동, 스페이스로 섞기, Enter로 색 담기')
    canvas.tabIndex = 0
    let x = width / 2,
      y = height / 2
    let drag
    function draw() {
      ctx.putImageData(tray, 0, 0)
      if (canvas.matches(':focus-visible')) {
        ctx.beginPath()
        ctx.arc(x, y, 6, 0, Math.PI * 2)
        ctx.strokeStyle = 'white'
        ctx.lineWidth = 4
        ctx.stroke()
        ctx.strokeStyle = '#252836'
        ctx.lineWidth = 2
        ctx.stroke()
      }
    }
    function move(u, v) {
      x = Math.max(0, Math.min(width - 1, Math.round(u)))
      y = Math.max(0, Math.min(height - 1, Math.round(v)))
    }
    function locate(e) {
      const rect = canvas.getBoundingClientRect()
      move(
        ((e.clientX - rect.left) * width) / rect.width,
        ((e.clientY - rect.top) * height) / rect.height,
      )
    }
    canvas.onpointerdown = (e) => {
      if (e.button !== 0 || drag) return
      canvas.setPointerCapture(e.pointerId)
      locate(e)
      drag = { id: e.pointerId, brush: rgb(wash.color), paint: rgb(wash.color), x, y }
      // Tapping a painted spot picks its color. Start blending only after movement.
      if (wash.tip === 'tube' || !sample(x, y)) dab(x, y, drag.brush)
      draw()
    }
    canvas.onpointermove = (e) => {
      if (drag?.id !== e.pointerId) return
      locate(e)
      const dx = x - drag.x
      const dy = y - drag.y
      const length = Math.hypot(dx, dy)
      if (length < 4) return
      for (let distance = 4; distance <= length; distance += 4) {
        const u = Math.round(drag.x + (dx * distance) / length)
        const v = Math.round(drag.y + (dy * distance) / length)
        drag.brush = dab(u, v, mixPigments(drag.brush, drag.paint, 0.13))
      }
      drag.x = x
      drag.y = y
      draw()
    }
    canvas.onpointerup = (e) => {
      if (drag?.id !== e.pointerId) return
      const color = sample(x, y) ?? drag.brush
      drag = null
      load(hex(color))
    }
    canvas.onlostpointercapture = (e) => {
      if (drag?.id === e.pointerId) drag = null
    }
    canvas.onfocus = canvas.onblur = draw
    canvas.onkeydown = (e) => {
      if (e.key === 'ArrowLeft') move(x - 8, y)
      else if (e.key === 'ArrowRight') move(x + 8, y)
      else if (e.key === 'ArrowDown') move(x, y + 8)
      else if (e.key === 'ArrowUp') move(x, y - 8)
      else if (e.key === ' ') dab(x, y, rgb(wash.color))
      else if (e.key === 'Enter') {
        const color = sample(x, y)
        if (color) load(hex(color))
      } else return
      e.preventDefault()
      e.stopPropagation()
      draw()
    }
    draw()
  }
  return controls.preview(bind, width, height)
}
