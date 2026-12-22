import { clamp, point } from './coordinates.js'
export function createViewport({ stage, paper, view, getDoc, paint, overlay }) {
  const screen = (p) => ({ x: (p.x - view.x) / view.s, y: (p.y - stage.offsetTop - view.y) / view.s })
  const coords = (e) => screen(point(e))
  let minScale = 0.08,
    maxScale = 6
  const zoomScale = (scale) => clamp(scale, minScale, maxScale)

  function layout() {
    const { width, height } = getDoc()
    Object.assign(paper.style, {
      width: width * view.s + 'px',
      height: height * view.s + 'px',
      top: view.y + 'px',
      left: view.x + 'px',
    })
    document.querySelector('.pct').textContent = Math.round(view.s * 100) + '%'
    paint()
    overlay()
  }
  function fit() {
    const css = getComputedStyle(stage),
      gap = parseFloat(css.getPropertyValue('--gap')),
      dock = parseFloat(css.getPropertyValue('--dock'))
    const compact = matchMedia('(max-width:760px),(max-height:540px)').matches
    const landscape = compact && matchMedia('(max-height:540px) and (orientation:landscape)').matches
    const top = landscape ? 56 : compact ? 70 : gap + 5
    const bottom = dock + gap + (landscape ? 8 : compact ? 74 : gap)
    const w = stage.clientWidth,
      h = stage.clientHeight
    const { width, height } = getDoc()
    const availableWidth = Math.max(1, w - (compact ? 24 : 238))
    const availableHeight = Math.max(1, h - top - bottom)
    view.s = Math.min(availableWidth / width, availableHeight / height)
    minScale = Math.min(0.08, view.s / 6)
    maxScale = Math.max(6, view.s * 6)
    view.x = (w - width * view.s) / 2
    view.y = top + (availableHeight - height * view.s) / 2
    layout()
  }
  function zoom(
    mult,
    p = { x: stage.clientWidth / 2, y: stage.clientHeight / 2 + stage.offsetTop - 40 },
  ) {
    const q = screen(p)
    view.s = zoomScale(view.s * mult)
    view.x = p.x - q.x * view.s
    view.y = p.y - stage.offsetTop - q.y * view.s
    layout()
  }
  window.addEventListener('resize', fit)

  return { layout, coords, fit, zoom, zoomScale }
}
