import { hit, matrix } from '../scene/index.js'
import { sound } from '../audio/sound.js'
import { point, mid, dist, clamp } from './coordinates.js'
import { createGuides } from './guides.js'
import { createDrawing } from './drawing.js'
import { createFill } from './fill.js'
import { createSketch } from './sketch.js'
import { startTouch, moveTouch } from './touch.js'
import { createBezier } from './bezier.js'
import { createBlobPreview } from './blob-preview.js'
import { createDrawingCursor } from './drawing-cursor.js'
import { ballPath, pickBall } from './balls.js'
import { finishErase } from '../scene/erase.js'
import { pruneGroups } from '../scene/hierarchy.js'
import { transform } from './transform.js'
import { bindKeyboard } from './keyboard.js'
import { createViewport } from './viewport.js'
import { createTextEditor } from '../text/editor.js'
import { corners, selectedItems, selectHit, selectBox, selectDivider } from '../scene/selection.js'
import { nearestSegment } from '../geometry/curves.js'
import { insertNode, isNodeMode } from '../scene/node-edit.js'

export function setupInput({
  state: s,
  restoreGesture,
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
  resetTool,
  color,
  refreshPalette,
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
  const overlay = () => {
    if (s.tool !== 'touch' && s.tool !== 'eraser') cursor.style.display = 'none'
    guides.overlay(space)
    text.layout()
    blobPreview.refresh()
    drawingCursor.update()
  }
  const text = createTextEditor({
    state: s,
    paper,
    activeLayer,
    paint,
    commit,
    notify,
    tool,
    close,
    overlay,
  })
  const { coords, fit, fitPoints, zoom, layout, zoomScale, reflow } = createViewport({
    stage,
    paper,
    view,
    getDoc: () => s.doc,
    paint,
    overlay,
  })
  const drawing = createDrawing({ state: s, stage, activeLayer, commit, notify, coords })
  const curve = createBezier(s, {
    activeLayer,
    matrices: drawing.matrices,
    overlay,
    panels,
    notify,
    commit,
  })
  const blobPreview = createBlobPreview({
    state: s,
    art,
    activeLayer,
    drawing,
    coords,
    suspended: () => space || s.hand || s.picking || pointers.size > 0,
  })
  const fill = createFill(s, { drawing, overlay, panels, paint, commit, notify, refreshPalette })
  const sketch = createSketch(s, { drawing, curve, overlay, commit })
  const brushDragging = () =>
    (s.tool === 'pen' && (drag?.t === 'pen' || drag?.t === 'bezier')) ||
    (s.tool === 'blob' && drag?.t === 'blob')
  const drawingCursor = createDrawingCursor({
    state: s,
    stage,
    art,
    coords,
    blobPreview,
    isDrawing: brushDragging,
    suspended: () => space || s.hand || s.picking || (pointers.size > 0 && !brushDragging()),
  })
  function fitSelection() {
    if (drag || pinch) return
    notify('')
    const items = s.tool === 'transform' ? selectedItems(s) : []
    const item = items[0]
    s.hand = false
    s.picking = !item && s.picking !== 'area' ? 'area' : false
    close()
    if (!item) {
      overlay()
      if (s.picking === 'area') notify('화면에 맞출 영역을 드래그하세요.')
      return
    }
    if (isNodeMode(s.mode) && s.nodeEdit?.selected.size) {
      const m = matrix(item)
      const points = []
      for (const n of s.nodeEdit.selected) {
        points.push(m.transformPoint(n))
        if (s.nodeEdit.selected.size === 1) {
          points.push(
            m.transformPoint({ x: n.inX, y: n.inY }),
            m.transformPoint({ x: n.outX, y: n.outY }),
          )
        }
      }
      fitPoints(points)
    } else if (s.mode === 'cuts' && s.nodeEdit?.d) {
      fitPoints(corners({ m: item.m, d: s.nodeEdit.d }))
    } else if (s.mode === 'balls' && item.balls?.includes(s.ball)) {
      fitPoints(corners({ m: item.m, d: ballPath(item, s.ball) }))
    } else fitPoints(items.flatMap(corners))
  }
  function moveOrigin(p) {
    const { docId, width, height } = s.doc
    s.symOrigin = { docId, x: clamp(p.x / width, 0, 1), y: clamp(p.y / height, 0, 1) }
    overlay()
  }
  function nearSegment(e) {
    if (!s.nodeEdit?.d) return null
    return nearestSegment(
      { d: s.nodeEdit.d, m: s.nodeEdit.item.m },
      coords(e),
      (e.pointerType === 'touch' ? 18 : 9) / view.s,
    )
  }
  function addNode(e, explicit) {
    const edit = s.nodeEdit
    if (!edit || selectedItems(s)[0] !== edit.item) return
    const hit = nearSegment(e)
    if (!hit || hit.distance * view.s < (explicit ? 3 : 6)) {
      if (explicit)
        notify(hit ? '기존 노드에서 조금 떨어진 곳을 누르세요.' : '점과 점 사이의 선을 누르세요.')
      return
    }
    if (!insertNode(edit, hit)) return
    notify('')
    s.picking = false
    commit()
    panels()
  }
  function down(e) {
    const marker = e.target.closest('[data-origin]')
    if (e.button > 1 || (!marker && ![art, stage, paper].includes(e.target))) return
    e.preventDefault()
    if (drag && e.pointerType !== 'touch') return
    if (text.active && !s.picking && e.button === 0) {
      const outside = e.target !== art
      text.finish().then((ok) => {
        if (ok && (outside || s.tool === 'text')) resetTool()
      })
      return
    }
    if (!text.active) art.focus({ preventScroll: true })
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
    const settingOrigin = s.picking === 'origin'
    if (s.picking === 'area' && e.button === 0 && !space) {
      notify('')
      drag = { ...base, t: 'area' }
      return
    }
    if (s.picking === 'node' && e.button === 0 && !space) {
      drag = { ...base, t: 'insert' }
      return
    }
    if (
      s.sym &&
      e.button === 0 &&
      !space &&
      !s.hand &&
      ((settingOrigin && (e.target === art || marker)) ||
        (s.panel === 'sym' && dist(p, s.center) * view.s <= (e.pointerType === 'touch' ? 22 : 14)))
    ) {
      drag = { ...base, t: 'origin', previous: s.symOrigin }
      if (settingOrigin) moveOrigin(p)
      return
    }
    const keepSettings =
      s.panel === 'tool' && (s.tool === 'transform' || $('#inspector').offsetWidth > 0)
    if (s.panel && s.panel !== 'layers' && !keepSettings) close()
    const margin = e.target !== art && !guides.handles.some((h) => dist(p, h.p) < 12 / view.s)
    if (e.button === 1 || space || s.hand || margin) {
      // Defer a workspace click until release so panning and pinching keep the current tool.
      const canClick = e.button === 0 && !space && margin
      drag = { ...base, t: 'pan', view: { ...view }, canClick }
      return
    }
    if (s.picking === 'color') {
      const x = clamp(Math.floor((p.x * art.width) / s.doc.width), 0, art.width - 1)
      const y = clamp(Math.floor((p.y * art.height) / s.doc.height), 0, art.height - 1)
      const [r, g, b] = art.getContext('2d').getImageData(x, y, 1, 1).data
      s.picking = false
      notify('')
      color('#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join(''))
      overlay()
      return
    }
    if (s.tool === 'text') {
      drag = { ...base, t: 'text' }
      return
    }
    if (s.tool === 'touch') {
      drag = startTouch(s, p, notify)
      return
    }
    if (s.sketching) {
      drag = sketch.down(base)
      return
    }
    if (s.tool === 'pen' && s.pen.penMode === 'bezier') {
      drag = curve.down(base)
      return
    }
    // The committed frame is immutable until release. Only a cancelled
    // gesture needs a fresh copy, even for documents with long pen strokes.
    const before = s.doc
    if (s.tool === 'transform') {
      const current = selected()
      const priority = (h) => Number(!!s.ball && current?.balls?.[h.j] === s.ball)
      let handle =
        e.shiftKey && s.mode === 'balls'
          ? null
          : guides.handles
              .filter((h) => dist(h.p, p) < (e.pointerType === 'touch' ? 17 : 10) / view.s)
              .sort((a, b) => dist(a.p, p) - dist(b.p, p) || priority(b) - priority(a))[0]
      if (isNodeMode(s.mode) && handle?.n) {
        const chosen = s.nodeEdit.selected
        const toggle = e.shiftKey && handle.t === 'node'
        if (toggle && chosen.has(handle.n)) chosen.delete(handle.n)
        else {
          if (!toggle && !chosen.has(handle.n)) chosen.clear()
          chosen.add(handle.n)
        }
        overlay()
        panels()
        if (toggle) return
      }
      if (s.mode === 'balls' && current?.balls && !e.shiftKey) {
        handle ??= pickBall(current, p)
        if (handle) {
          s.ball = current.balls[handle.j]
          overlay()
          panels()
        }
      }
      const dividerIndex =
        !handle && !e.shiftKey ? sketch.hit(p, e.pointerType === 'touch' ? 15 : 7) : -1
      if (dividerIndex >= 0) {
        if (s.selectedDivider?.index !== dividerIndex) selectDivider(s, dividerIndex)
        else s.nodeEdit?.selected.clear()
        overlay()
        panels()
      } else if (!handle) {
        const found = hit(s.doc, p, s.pin, false, 4 / view.s, true)
        if (
          !e.shiftKey &&
          isNodeMode(s.mode) &&
          s.nodeEdit &&
          (found?.i === current || nearSegment(e))
        ) {
          s.nodeEdit.selected.clear()
          overlay()
          panels()
          return
        }
        if (!e.shiftKey && s.mode === 'balls' && found?.i === current && current) return
        if (!found) {
          const previous = new Set(s.ids)
          if (!e.shiftKey || s.selectedDivider) s.selected = null
          s.mode = 'move'
          drag = { ...base, t: 'marquee', previous, baseIds: new Set(s.ids) }
          overlay()
          panels()
          return
        }
        if (e.shiftKey || !s.ids.has(found.i.id)) {
          if (!selectHit(s, found.i, e.shiftKey)) {
            notify('그룹의 모든 레이어를 표시하고 잠금을 해제한 뒤 자동 레이어로 선택해 주세요.')
            return
          }
        }
        overlay()
        panels()
        if (e.shiftKey) return
      }
      const items = selectedItems(s)
      const i = items[0]
      if (!i) return
      drag = {
        ...base,
        before,
        t: handle?.t || 'move',
        i,
        handle,
        originals: items.map((item) => [item, matrix(item)]),
        dividerPath: s.selectedDivider?.d,
        ballOrigin: handle?.t === 'ball' ? { ...i.balls[handle.j] } : null,
      }
      return
    }
    if (s.tool === 'fill') {
      drag = fill.down(base)
      return
    }
    if (s.tool === 'eraser' && s.eraseMode === 'object') {
      drag = { ...base, before, t: 'delete' }
      drawing.removeAt(p)
      paint()
      return
    }

    drag = drawing.begin(e, base, before)
    if (drag) paint()
  }
  function move(e) {
    const p = coords(e)
    if (
      (e.target === art || drag?.t === 'touch') &&
      (s.tool === 'eraser' || s.tool === 'touch') &&
      !space &&
      !s.hand &&
      !s.picking
    ) {
      const size = (s.tool === 'touch' ? s.touchSize : s.eraser) * view.s
      Object.assign(cursor.style, {
        display: 'block',
        width: size + 'px',
        height: size + 'px',
        left: e.clientX + 'px',
        top: e.clientY + 'px',
      })
    } else cursor.style.display = 'none'
    if (!pointers.has(e.pointerId)) {
      if (s.curve && !drag && !pinch) {
        s.curve.hover = e.target === art && !space && !s.hand && !s.picking ? p : null
        overlay()
      }
      return
    }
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
    if (t === 'bezier') return curve.handle(p)
    if (t === 'origin') return moveOrigin(p)

    if (t === 'pan') {
      if (drag.canClick && dist(point(e), drag.start) <= 4) return
      drag.canClick = false
      view.x = drag.view.x + e.clientX - drag.start.x
      view.y = drag.view.y + e.clientY - drag.start.y
      layout()
      return
    }
    if (t === 'touch') {
      moveTouch(drag, p)
      paint()
      return
    }
    if (t === 'sketch') return sketch.move(drag, p, e.shiftKey)
    if (t === 'fill') return fill.move(drag, p)
    if (t === 'insert') return
    if (t === 'marquee' || t === 'area') {
      s.marquee = { a: drag.p, b: p }
      overlay()
      return
    }
    if (t === 'text') return text.preview(drag.p, p)

    if (t === 'delete' || t === 'pen' || t === 'blob') drawing.move(drag, e, p)
    else transform(s, drag, p, e)
    if (!drag.dividerPath) paint()
    if (s.tool === 'transform') overlay()
  }
  function cancel() {
    if (drag?.t === 'fill') fill.clear()
    if (drag?.t === 'sketch') sketch.clear()
    s.transformGuide = null
    if (drag?.t === 'bezier' && s.curve) curve.undo()
    if (drag?.t === 'area') {
      s.marquee = null
      s.picking = false
    }
    if (drag?.t === 'origin') s.symOrigin = drag.previous
    if (drag?.t === 'marquee') {
      s.ids = drag.previous
      s.marquee = null
      panels()
    }
    if (drag?.t === 'text') text.clearPreview()
    if (drag?.before && drag.before === s.doc) {
      s.doc = restoreGesture()
      s.ball = null
      s.nodeEdit = null
      panels()
    }
    s.eraserPreview = null
    drag = null
    sound.end()
    overlay()
    paint()
  }
  function up(e) {
    pointers.delete(e.pointerId)
    if (!pointers.size) pinch = null
    if (!drag) return
    s.transformGuide = null
    sound.end()
    if (e.type === 'pointercancel') {
      cancel()
      return
    }
    if (drag.t === 'bezier') {
      curve.handle(coords(e))
    } else if (drag.t === 'insert') {
      addNode(e, true)
    } else if (drag.t === 'area') {
      s.marquee = null
      s.picking = false
      if (dist(point(e), drag.start) > 5) fitPoints([drag.p, coords(e)], 12)
      else overlay()
    } else if (drag.t === 'origin') {
      if (s.picking === 'origin') {
        s.picking = false
        notify('대칭 기준점을 옮겼습니다.')
      }
      overlay()
    } else if (drag.t === 'pan') {
      if (drag.canClick && dist(point(e), drag.start) <= 4) resetTool()
    } else if (drag.t === 'marquee') {
      selectBox(s, drag.p, coords(e), drag.baseIds)
      s.marquee = null
      overlay()
      panels()
    } else if (drag.t === 'text') text.place(drag.p, coords(e))
    else if (drag.t === 'sketch') sketch.up(drag, coords(e), e.shiftKey)
    else if (drag.t === 'fill') fill.up(drag, coords(e))
    else if (drag.t === 'touch') {
      moveTouch(drag, coords(e))
      commit()
    } else {
      if (drag.t === 'node' && !drag.lastNodePoint) {
        // Dragging keeps the whole selection. A plain click singles out this anchor.
        s.nodeEdit.selected.clear()
        s.nodeEdit.selected.add(drag.handle.n)
      }
      if (drag.eraser) {
        s.eraserPreview = null
        const layer = drag.eraser.layer
        const count = layer.items.length
        finishErase(layer, drag.items)
        if (count !== layer.items.length) pruneGroups(s.doc)
      }
      if (drag.t === 'delete') pruneGroups(s.doc)
      commit()
      panels()
    }
    drag = null
  }
  stage.addEventListener('pointerdown', down)
  stage.addEventListener('pointerdown', drawingCursor.start)
  stage.addEventListener('pointermove', move)
  stage.addEventListener('pointerup', up)
  stage.addEventListener('pointerup', blobPreview.resume)
  stage.addEventListener('pointerup', drawingCursor.resume)
  stage.addEventListener('pointercancel', up)
  art.addEventListener('pointerleave', () => (cursor.style.display = 'none'))
  stage.addEventListener('dblclick', (e) => {
    if (
      !space &&
      !s.hand &&
      !s.picking &&
      s.tool === 'transform' &&
      selected() &&
      (e.target === art || e.target === stage)
    ) {
      if (isNodeMode(s.mode)) return addNode(e, false)
      if (selected().text) return text.edit(selected())
      if (selected().raster) return
      if (s.mode === 'balls') return
      s.ball = null
      s.mode = selected().balls ? 'balls' : 'nodes'
      overlay()
      open('tool')
    }
  })
  stage.addEventListener(
    'wheel',
    (e) => {
      if (e.target.closest('#inspector, #rail, #zoom')) return
      e.preventDefault()
      zoom(Math.exp(-e.deltaY * 0.0015), point(e))
    },
    { passive: false },
  )

  bindKeyboard({
    state: s,
    text,
    isDragging: () => !!drag,
    setSpace: (value) => {
      space = value
    },
    overlay,
    action,
    resetTool,
    tool,
  })
  window.addEventListener('blur', () => {
    space = false
    if (drag) cancel()
    pointers.clear()
    pinch = null
  })
  return {
    fit,
    fitSelection,
    zoom,
    overlay,
    text,
    curve,
    fill,
    sketch,
    reflow,
    updateDrawingCursor: drawingCursor.update,
  }
}
