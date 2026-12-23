import { clamp, point } from './coordinates.js'
export function createViewport({ stage, paper, view, getDoc, paint, overlay }) {
  const dock = stage.querySelector('#dock')
  const controls = stage.querySelector('#workspace-controls')
  const zoomBar = stage.querySelector('#zoom')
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
    const x = parseFloat(getComputedStyle(stage).getPropertyValue('--rail'))
    const workspace = stage.getBoundingClientRect()
    let top = 14,
      bottom = 14
    for (const bar of x ? [controls, zoomBar] : [dock, controls, zoomBar]) {
      const r = bar.getBoundingClientRect()
      if (r.top + r.height / 2 < workspace.top + workspace.height / 2)
        top = Math.max(top, r.bottom - workspace.top + 8)
      else bottom = Math.max(bottom, workspace.bottom - r.top + 8)
    }
    return {
      x,
      y: top,
      w: stage.clientWidth - x,
      h: stage.clientHeight - top - bottom,
      margin: x ? 18 : 8,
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
