import { framePath } from './render.js'
import { clamp, moveDivider, resizeItem, splitPanel, tail, uid } from './model.js'
import { copyPanels } from './snapshots.js'

const hasTail = (i) => i.type === 'bubble' && !['plain', 'caption'].includes(i.style)
const relative = (a, b) => ({ x: a.x - b.x, y: a.y - b.y })
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
function nearStroke(item, x, y, radius) {
  const { w, h, points } = item
  if (x < -radius || y < -radius || x > w + radius || y > h + radius) return false
  if (item.flip) x = w - x
  let ax = points[0][0] * w,
    ay = points[0][1] * h
  const limit = radius * radius
  for (const point of points) {
    const bx = point[0] * w,
      by = point[1] * h
    const dx = bx - ax,
      dy = by - ay
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1)
    if ((x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= limit) return true
    ax = bx
    ay = by
  }
  return false
}
function hit(item, p, r) {
  const x = p.x - item.x,
    y = p.y - item.y
  if (item.type === 'stroke') return nearStroke(item, x, y, r + item.weight / 2)
  return x >= 0 && y >= 0 && x <= item.w && y <= item.h
}

export function bindCanvas(canvas, s, api) {
  const ctx = canvas.getContext('2d')
  let drag
  const position = (e) => {
    const box = canvas.getBoundingClientRect()
    return {
      x: ((e.clientX - box.left) / box.width) * s.book.width,
      y: ((e.clientY - box.top) / box.height) * s.page.height,
    }
  }
  const unit = () => s.book.width / canvas.getBoundingClientRect().width
  function handles() {
    const { item, panel } = s
    if (!item) return []
    const x = panel.x + item.x,
      y = panel.y + item.y
    const pts = [{ x: x + item.w, y: y + item.h, mode: 'resize' }]
    if (hasTail(item)) {
      const t = tail(item, panel)
      pts.unshift({ x: x + t.tailX, y: y + t.tailY, mode: 'tail' })
    }
    return pts
  }
  function overlay() {
    const { panel, page, item } = s,
      scale = unit()
    const { width, height } = canvas.parentElement.firstElementChild
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    ctx.clearRect(0, 0, width, height)
    ctx.save()
    ctx.scale(canvas.width / s.book.width, canvas.height / page.height)
    ctx.lineWidth = 2 * scale
    ctx.strokeStyle = '#5956ef'
    if (!item && page.panels.length > 1) {
      ctx.save()
      ctx.translate(panel.x, panel.y)
      ctx.setLineDash([6 * scale, 4 * scale])
      ctx.stroke(framePath(panel, page.radius))
      ctx.restore()
    }
    if (item) {
      ctx.strokeRect(item.x + panel.x, item.y + panel.y, item.w, item.h)
      for (const h of handles()) {
        ctx.beginPath()
        ctx.arc(h.x, h.y, 6 * scale, 0, 2 * Math.PI)
        ctx.fillStyle = h.mode === 'tail' ? '#ffc659' : '#fff'
        ctx.fill()
        ctx.stroke()
      }
    }
    if (drag?.mode === 'cut') {
      ctx.beginPath()
      ctx.moveTo(drag.from.x, drag.from.y)
      ctx.lineTo(drag.last.x, drag.last.y)
      ctx.stroke()
    }
    ctx.restore()
  }
  function divider(q) {
    if (s.tool !== 'frames') return
    const { page, book } = s
    const tolerance = Math.max(9 * unit(), page.gutter / 2)
    for (const p of page.panels) {
      for (const axis of [0, 1]) {
        const value = p.cell[axis + 2]
        if (value >= 1 || !page.panels.some((y) => y.cell[axis] === value)) continue
        const extent = (axis ? page.height : book.width) - page.margin * 2 + page.gutter
        const offset = page.margin - page.gutter / 2
        if (Math.abs((axis ? q.y : q.x) - value * extent - offset) < tolerance)
          return { axis, value, extent, offset, mode: 'divider' }
      }
    }
  }
  function erase(q) {
    const { panel } = s
    const point = relative(q, panel)
    const radius = 6 * unit()
    const i = panel.items.findLastIndex((i) => i.type === 'stroke' && hit(i, point, radius))
    if (i >= 0) {
      panel.items.splice(i, 1)
      drag.changed = true
      return true
    }
    return false
  }
  const inside = (p, q) => ctx.isPointInPath(framePath(p, s.page.radius), q.x - p.x, q.y - p.y)
  canvas.onpointerdown = (e) => {
    if (drag || e.button !== 0) return
    if (s.tool === 'pan') {
      canvas.setPointerCapture(e.pointerId)
      drag = { pointer: e.pointerId, mode: 'pan', x: e.clientX, y: e.clientY }
      return
    }
    canvas.focus({ preventScroll: true })
    const q = position(e)
    const previousPanel = s.pi,
      previousId = s.id
    let mode = s.tool
    const scale = unit()
    const handle = handles().find((h) => distance(q, h) < 14 * scale)
    const boundary = divider(q)
    if (boundary) boundary.original = s.page.panels
    const bleed =
      mode === 'select' &&
      !handle &&
      s.page.panels.findLast((p) => p.items.some((i) => i.overflow && hit(i, relative(q, p), 5 * scale)))
    const p = handle
      ? s.panel
      : (s.tool === 'select' && bleed) || s.page.panels.find((p) => inside(p, q))
    if (!p && !boundary) return
    if (mode === 'outline' && p !== s.panel) return
    if (p) s.pi = s.page.panels.indexOf(p)
    if (!handle) s.id = null
    if (boundary) mode = 'divider'
    else if (handle) mode = handle.mode
    else if (mode === 'frames') mode = 'cut'
    else if (mode === 'select') {
      const point = relative(q, p)
      const item =
        p.items.findLast((i) => i.overflow && hit(i, point, 5 * scale)) ??
        p.items.findLast((i) => hit(i, point, 5 * scale))
      s.id = item?.id
      mode = item ? 'move' : 'select'
    }
    canvas.setPointerCapture(e.pointerId)
    drag = { ...boundary, pointer: e.pointerId, mode, from: q, last: q, base: s.item && { ...s.item } }
    if (mode === 'pen' || mode === 'outline') {
      const start = relative(q, p)
      drag.points = [start]
      drag.path = new Path2D()
      drag.path.moveTo(start.x, start.y)
    }
    if (previousPanel !== s.pi || previousId !== s.id) api.inspect()
    if (mode === 'erase' && erase(q)) api.paint()
    else overlay()
  }
  canvas.onpointermove = (e) => {
    if (!drag) {
      const d = s.tool === 'frames' && divider(position(e))
      canvas.style.cursor = d
        ? d.axis
          ? 'ns-resize'
          : 'ew-resize'
        : s.tool === 'select'
          ? 'default'
          : s.tool === 'pan'
            ? 'grab'
            : 'crosshair'
      return
    }
    if (e.pointerId !== drag.pointer) return
    const { mode } = drag
    if (mode === 'pan') {
      canvas.closest('.toon-stage').scrollBy(drag.x - e.clientX, drag.y - e.clientY)
      drag.x = e.clientX
      drag.y = e.clientY
      return
    }
    if (mode === 'select' || mode === 'background') return
    const q = position(e)
    drag.last = q
    if (mode === 'erase' && !erase(q)) return
    if (mode === 'pen' || mode === 'outline') {
      const point = relative(q, s.panel)
      if (distance(drag.points.at(-1), point) <= unit() * 0.5) return
      drag.points.push(point)
      drag.path.lineTo(point.x, point.y)
    }
    // Keep every ink and eraser sample, but preview only once per display frame.
    drag.frame ??= requestAnimationFrame(preview)
  }
  function transform() {
    const { mode, base, from, last: q } = drag
    const { item, panel } = s
    if (mode === 'divider') {
      const { axis, offset, extent } = drag
      s.page.panels = copyPanels(drag.original)
      moveDivider(s.book, s.page, axis, drag.value, ((axis ? q.y : q.x) - offset) / extent)
    }
    if (mode === 'move') {
      item.x = base.x + q.x - from.x
      item.y = base.y + q.y - from.y
    }
    if (mode === 'resize') {
      Object.assign(item, base)
      const f = ((q.x - from.x) * base.w + (q.y - from.y) * base.h) / (base.w ** 2 + base.h ** 2) + 1
      resizeItem(item, clamp(f, 12 / Math.max(base.w, base.h), 8192 / Math.max(base.w, base.h)))
    }
    if (mode === 'tail') {
      delete item.target
      item.tailX = q.x - panel.x - item.x
      item.tailY = q.y - panel.y - item.y
    }
    drag.changed = true
  }
  function preview() {
    const { mode } = drag
    drag.frame = null
    if (mode === 'pen' || mode === 'outline') {
      overlay()
      previewStroke()
    } else if (mode === 'cut') overlay()
    else {
      if (mode !== 'erase') transform()
      api.paint()
    }
  }
  function previewStroke() {
    ctx.save()
    ctx.scale(canvas.width / s.book.width, canvas.height / s.page.height)
    ctx.translate(s.panel.x, s.panel.y)
    ctx.clip(framePath(s.panel, s.page.radius))
    ctx.strokeStyle = drag.mode === 'outline' ? '#5956ef' : s.pen.color
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.lineWidth = s.pen.weight
    ctx.stroke(drag.path)
    ctx.restore()
  }
  function finish(e) {
    if (!drag || drag.pointer !== e.pointerId) return
    if (drag.frame != null) {
      cancelAnimationFrame(drag.frame)
      if (['divider', 'move', 'resize', 'tail'].includes(drag.mode)) transform()
    }
    const { panel, book, page } = s
    if (drag.mode === 'outline' && drag.points.length > 4) {
      const points = drag.points.map((q) => [clamp(q.x / panel.w, 0, 1), clamp(q.y / panel.h, 0, 1)])
      const area = points.reduce(
        (sum, [x, y], i) => sum + x * points.at(i - 1)[1] - y * points.at(i - 1)[0],
        0,
      )
      if (Math.abs(area) > 0.02) {
        panel.shape = points
        drag.changed = true
        api.select(null, false, 'frames')
      } else api.note('컷 영역을 조금 더 크게 그려 주세요.')
    }
    if (drag.mode === 'pen') {
      let x = Infinity,
        y = Infinity,
        r = -Infinity,
        b = -Infinity
      for (const p of drag.points) {
        x = Math.min(x, p.x)
        y = Math.min(y, p.y)
        r = Math.max(r, p.x)
        b = Math.max(b, p.y)
      }
      const w = Math.max(1, r - x),
        h = Math.max(1, b - y)
      panel.items.push({
        ...s.pen,
        id: uid(),
        type: 'stroke',
        x,
        y,
        w,
        h,
        points: drag.points.map((p) => [(p.x - x) / w, (p.y - y) / h]),
      })
      drag.changed = true
    }
    if (drag.mode === 'cut' && distance(drag.from, drag.last) > 10 * unit()) {
      drag.changed = splitPanel(
        book,
        page,
        panel,
        relative(drag.from, panel),
        relative(drag.last, panel),
      )
      if (!drag.changed) api.note('직사각형 컷의 가운데를 가로지르는 선을 그어 주세요.')
    }
    const { changed } = drag
    drag = null
    if (changed) api.commit()
    else overlay()
  }
  canvas.onpointerup = canvas.onlostpointercapture = finish
  canvas.ondblclick = () => {
    if (s.item?.text != null) api.editText()
    else if (s.item?.type === 'drawing') api.editDrawing()
  }
  return { overlay, busy: () => !!drag }
}
