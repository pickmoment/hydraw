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
  function workspace() {
    const css = getComputedStyle(stage)
    const length = (k) => parseFloat(css.getPropertyValue('--' + k))
    const compact = !length('rail')
    const landscape = compact && matchMedia('(max-height:599px) and (orientation:landscape)').matches
    const x = length('rail'),
      right = length('inspector')
    const top = landscape ? 52 : compact ? 64 : 28
    const bottom = compact ? length('dock') + length('gap') + (landscape ? 10 : 70) : 72
    return {
      x,
      y: top,
      w: stage.clientWidth - x - right,
      h: stage.clientHeight - top - bottom,
      margin: compact ? 10 : 28,
    }
  }
  function fit() {
    const area = workspace()
    const { width, height } = getDoc()
    view.s = Math.min(Math.max(1, area.w - area.margin * 2) / width, Math.max(1, area.h) / height)
    minScale = Math.min(0.08, view.s / 6)
    maxScale = Math.max(6, view.s * 6)
    view.x = area.x + (area.w - width * view.s) / 2
    view.y = area.y + (area.h - height * view.s) / 2
    layout()
  }
  // Fit document-space points inside the unobstructed workspace. A single
  // point (or a horizontal/vertical line) is valid and uses the zoom cap.
  function fitPoints(points, padding = 44) {
    const area = workspace()
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity
    for (const { x, y } of points) {
      left = Math.min(x, left)
      top = Math.min(y, top)
      right = Math.max(x, right)
      bottom = Math.max(y, bottom)
    }
    if (!Number.isFinite(left + right + top + bottom)) return
    const pad = Math.min(padding, area.w / 5, area.h / 5)
    view.s = zoomScale(
      Math.min((area.w - 2 * pad) / (right - left), (area.h - 2 * pad) / (bottom - top)),
    )
    view.x = area.x + area.w / 2 - ((left + right) / 2) * view.s
    view.y = area.y + area.h / 2 - ((top + bottom) / 2) * view.s
    layout()
  }
  function zoom(mult, p) {
    if (!p) {
      const area = workspace()
      p = { x: area.x + area.w / 2, y: stage.offsetTop + area.y + area.h / 2 }
    }
    const q = screen(p)
    view.s = zoomScale(view.s * mult)
    view.x = p.x - q.x * view.s
    view.y = p.y - stage.offsetTop - q.y * view.s
    layout()
  }
  window.addEventListener('resize', fit)

  return { layout, coords, fit, fitPoints, zoom, zoomScale }
}
