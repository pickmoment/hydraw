import { clamp, point } from './coordinates.js'
export function createViewport({ stage, paper, view, getDoc, paint, overlay }) {
  const dock = stage.querySelector('#dock')
  const controls = stage.querySelector('#workspace-controls')
  const inspector = stage.querySelector('#inspector')
  const zoomBar = stage.querySelector('#zoom')
  function screen(p) {
    const { left, top } = stage.getBoundingClientRect()
    return { x: (p.x - left - view.x) / view.s, y: (p.y - top - view.y) / view.s }
  }
  function rotated(p, angle) {
    if (!angle) return p
    const { width, height } = getDoc()
    const radians = (angle * Math.PI) / 180
    const x = p.x - width / 2,
      y = p.y - height / 2
    return {
      x: width / 2 + x * Math.cos(radians) - y * Math.sin(radians),
      y: height / 2 + x * Math.sin(radians) + y * Math.cos(radians),
    }
  }
  const coords = (e) => rotated(screen(point(e)), -view.rotation)
  let minScale = 0.08,
    maxScale = 6,
    fitted = true,
    lastCenter
  const zoomScale = (scale) => clamp(scale, minScale, maxScale)
  const center = ({ x, y, w, h }) => ({ x: x + w / 2, y: y + h / 2 })

  function draw(area = workspace()) {
    lastCenter = center(area)
    view.center = rotated(
      {
        x: (lastCenter.x - view.x) / view.s,
        y: (lastCenter.y - view.y) / view.s,
      },
      -view.rotation,
    )
    view.right = area.x + area.w
    view.bottom = stage.offsetTop + area.y + area.h
    const { width, height } = getDoc()
    Object.assign(paper.style, {
      width: width * view.s + 'px',
      height: height * view.s + 'px',
      top: view.y + 'px',
      left: view.x + 'px',
      rotate: view.rotation ? view.rotation + 'deg' : '',
    })
    const percent = document.querySelector('.pct')
    percent.textContent = Math.round(view.s * 100) + '%'
    percent.setAttribute('aria-label', '확대율 ' + percent.textContent + ' · 화면에 맞춤')
    paint()
    overlay()
  }
  function layout() {
    fitted = false
    draw()
  }
  function workspace() {
    const x = stage.querySelector('#rail').offsetWidth
    const right = inspector.offsetWidth
    const workspace = stage.getBoundingClientRect()
    let top = x ? 22 : 12,
      bottom = x ? 22 + zoomBar.offsetHeight : 12
    for (const bar of x ? [] : [dock, controls, zoomBar]) {
      const r = bar.getBoundingClientRect()
      if (!r.height) continue
      if (r.top + r.height / 2 < workspace.top + workspace.height / 2)
        top = Math.max(top, r.bottom - workspace.top + 8)
      else bottom = Math.max(bottom, workspace.bottom - r.top + 8)
    }
    return {
      x,
      y: top,
      w: Math.max(1, stage.clientWidth - x - right),
      h: Math.max(1, stage.clientHeight - top - bottom),
      margin: x ? 24 : 12,
    }
  }
  function fit(area = workspace()) {
    const { width, height } = getDoc()
    const radians = ((view.rotation || 0) * Math.PI) / 180
    const cos = Math.abs(Math.cos(radians)),
      sin = Math.abs(Math.sin(radians))
    view.s = Math.min(
      Math.max(1, area.w - area.margin * 2) / (width * cos + height * sin),
      area.h / (height * cos + width * sin),
    )
    minScale = Math.min(0.08, view.s / 6)
    maxScale = Math.max(6, view.s * 6)
    view.x = area.x + (area.w - width * view.s) / 2
    view.y = area.y + (area.h - height * view.s) / 2
    fitted = true
    draw(area)
  }
  // Fit document-space points inside the unobstructed workspace. A single
  // point (or a horizontal/vertical line) is valid and uses the zoom cap.
  function fitPoints(points, padding = 44) {
    const area = workspace()
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity
    for (const pt of points) {
      const { x, y } = rotated(pt, view.rotation)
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
    const { left, top } = stage.getBoundingClientRect()
    if (!p) {
      const midpoint = center(workspace())
      p = { x: left + midpoint.x, y: top + midpoint.y }
    }
    const q = screen(p)
    view.s = zoomScale(view.s * mult)
    view.x = p.x - left - q.x * view.s
    view.y = p.y - top - q.y * view.s
    layout()
  }
  function reflow() {
    const area = workspace()
    if (fitted || !lastCenter) return fit(area)
    const next = center(area)
    view.x += next.x - lastCenter.x
    view.y += next.y - lastCenter.y
    draw(area)
  }

  function rotate(angle) {
    view.rotation = angle
    if (fitted) return fit()
    draw()
  }
  return { layout, coords, fit, fitPoints, zoom, zoomScale, reflow, rotate }
}
