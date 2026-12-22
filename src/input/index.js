import { hit, matrix } from '../scene/index.js'
import { sound } from '../audio/sound.js'
import { point, mid, dist, clamp } from './coordinates.js'
import { createGuides } from './guides.js'
import { createDrawing } from './drawing.js'
import { transform } from './transform.js'
import { bindKeyboard } from './keyboard.js'
import { createViewport } from './viewport.js'

export function setupInput({
  state: s,
  art,
  activeLayer,
  selected,
  paint,
  commit,
  notify,
  open,
  close,
  panels,
  tool,
  color,
  action,
}) {
  const $ = (sel) => document.querySelector(sel),
    paper = $('#paper'),
    guide = $('#overlay'),
    stage = $('#stage'),
    cursor = $('#cursor')
  const view = s.view,
    pointers = new Map()

  let drag,
    pinch,
    space = false
  const guides = createGuides({ state: s, guide, art, selected })
  const overlay = () => guides.overlay(space)
  const { coords, fit, zoom, layout, zoomScale } = createViewport({
    stage,
    paper,
    view,
    getDoc: () => s.doc,
    paint,
    overlay,
  })
  const drawing = createDrawing({ state: s, stage, activeLayer, commit, notify, coords })
  function down(e) {
    if (e.button > 1 || ![art, stage, paper].includes(e.target)) return
    e.preventDefault()
    if (drag && e.pointerType !== 'touch') return
    if (s.panel && s.panel !== 'layers' && !(s.panel === 'tool' && s.tool === 'transform')) close()
    stage.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, point(e))
    if (pointers.size > 1) {
      cancel()
      const [a, b] = [...pointers.values()]
      pinch = { d: dist(a, b) || 1, m: mid(a, b), view: { ...view } }
      return
    }
    const p = coords(e),
      base = { p, start: point(e), time: e.timeStamp }
    if (
      e.button === 1 ||
      space ||
      (e.target !== art && !guides.handles.some((h) => dist(p, h.p) < 12 / view.s))
    ) {
      drag = { ...base, t: 'pan', view: { ...view } }
      return
    }
    if (s.picking) {
      const x = clamp(Math.floor((p.x * art.width) / s.doc.width), 0, art.width - 1)
      const y = clamp(Math.floor((p.y * art.height) / s.doc.height), 0, art.height - 1)
      const [r, g, b] = art.getContext('2d').getImageData(x, y, 1, 1).data
      s.picking = false
      color('#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join(''))
      overlay()
      return
    }
    const before = structuredClone(s.doc)
    if (s.tool === 'transform') {
      const handle = guides.handles
        .filter((h) => dist(h.p, p) < (e.pointerType === 'touch' ? 17 : 10) / view.s)
        .sort((a, b) => dist(a.p, p) - dist(b.p, p))[0]
      let i = selected()
      if (!handle) {
        const found = hit(s.doc, p, s.pin, false, 4 / view.s)
        if (!found) {
          s.selected = null
          overlay()
          panels()
          return
        }
        if (found.i.id !== s.selected) {
          s.mode = 'move'
          s.selected = found.i.id
        }
        i = found.i
        overlay()
        panels()
      }
      if (!i) return
      drag = { ...base, before, t: handle?.t || 'move', i, m: matrix(i), handle }
      return
    }
    if (s.tool === 'fill') {
      drag = { ...base, t: 'fill' }
      return
    }
    if (s.tool === 'eraser' && s.eraseMode === 'object') {
      drag = { ...base, before, t: 'delete' }
      drawing.removeAt(p)
      paint(true)
      return
    }

    drag = drawing.begin(e, base, before)
    if (drag) paint(true)
  }
  function move(e) {
    const p = coords(e)
    if (e.target === art && s.tool === 'eraser' && !space) {
      const size = s.eraser * view.s
      Object.assign(cursor.style, {
        display: 'block',
        width: size + 'px',
        height: size + 'px',
        left: e.clientX + 'px',
        top: e.clientY + 'px',
      })
    } else cursor.style.display = 'none'
    if (!pointers.has(e.pointerId)) return
    pointers.set(e.pointerId, point(e))
    if (pinch) {
      if (pointers.size < 2) return
      const [a, b] = [...pointers.values()],
        m = mid(a, b),
        v = pinch.view
      view.s = zoomScale((v.s * dist(a, b)) / pinch.d)
      const ratio = view.s / v.s
      view.x = m.x - (pinch.m.x - v.x) * ratio
      view.y = m.y - stage.offsetTop - (pinch.m.y - stage.offsetTop - v.y) * ratio
      layout()
      return
    }
    if (!drag) return
    const { t } = drag

    if (t === 'pan') {
      view.x = drag.view.x + e.clientX - drag.start.x
      view.y = drag.view.y + e.clientY - drag.start.y
      layout()
      return
    }
    if (t === 'fill') return

    if (t === 'delete' || t === 'pen' || t === 'blob') drawing.move(drag, e, p)
    else transform(s, drag, p, e, guides)
    paint(true)
    if (s.tool === 'transform') overlay()
  }
  function cancel() {
    if (drag?.before) s.doc = drag.before
    drag = null
    guides.reset()
    sound.end()
    overlay()
    paint()
  }
  function up(e) {
    pointers.delete(e.pointerId)
    if (!pointers.size) pinch = null
    if (!drag) return
    sound.end()
    if (e.type === 'pointercancel') {
      cancel()
      return
    }
    if (drag.t === 'fill') drawing.flood(drag.p)
    else if (drag.t !== 'pan') {
      commit()
      panels()
    }
    drag = null
  }
  stage.addEventListener('pointerdown', down)
  stage.addEventListener('pointermove', move)
  stage.addEventListener('pointerup', up)
  stage.addEventListener('pointercancel', up)
  art.addEventListener('pointerleave', () => (cursor.style.display = 'none'))
  stage.addEventListener('dblclick', (e) => {
    if (s.tool === 'transform' && selected() && (e.target === art || e.target === stage)) {
      s.mode = selected().balls ? 'balls' : 'nodes'
      overlay()
      open('tool')
    }
  })
  stage.addEventListener(
    'wheel',
    (e) => {
      if (e.target.closest('#panel')) return
      e.preventDefault()
      zoom(Math.exp(-e.deltaY * 0.0015), point(e))
    },
    { passive: false },
  )

  bindKeyboard({
    state: s,
    isDragging: () => !!drag,
    setSpace: (value) => {
      space = value
    },
    overlay,
    action,
    close,
    tool,
    fit,
  })
  window.addEventListener('blur', () => {
    space = false
    if (drag) cancel()
    pointers.clear()
    pinch = null
  })
  return { fit, zoom, overlay }
}
