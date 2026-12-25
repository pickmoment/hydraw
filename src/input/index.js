import { hit, matrix } from '../scene/index.js'
import { sound } from '../audio/sound.js'
import { point, mid, dist, clamp } from './coordinates.js'
import { createGuides } from './guides.js'
import { createDrawing } from './drawing.js'
import { createFill } from './fill.js'
import { createSketch } from './sketch.js'
import { startTouch, moveTouch } from './touch.js'
import { createBezier } from './bezier.js'
import { createDrawingCursor } from './drawing-cursor.js'
import { finishErase } from '../scene/erase.js'
import { layerEditable, pruneGroups } from '../scene/hierarchy.js'
import { transform } from './transform.js'
import { bindKeyboard } from './keyboard.js'
import { createViewport } from './viewport.js'
import { createTextEditor } from '../text/editor.js'
import { corners, selectedItems, selectHit, selectBox, selectDividers } from '../scene/selection.js'
import { nearestSegment } from '../geometry/curves.js'
import { snapPoint } from '../geometry/divider-snap.js'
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
    if (drag?.t !== 'touch' && (s.tool !== 'eraser' || s.eraseMode === 'object'))
      cursor.style.display = 'none'
    guides.overlay(space)
    text.layout()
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
  const fill = createFill(s, { drawing, overlay, panels, paint, commit, notify, refreshPalette })
  const sketch = createSketch(s, { drawing, curve, overlay, commit, activeLayer, notify })
  const brushDragging = () =>
    drag?.t === s.tool || (drag?.t === 'bezier' && (s.tool === 'pen' || s.sketching))
  const drawingCursor = createDrawingCursor({
    state: s,
    stage,
    art,
    coords,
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
  function startMarquee(base, add, guidesOnly = false) {
    const previous = {
      ids: s.ids,
      dividerSelection: s.dividerSelection,
      mode: s.mode,
      nodeEdit: s.nodeEdit,
    }
    if (!add || (guidesOnly && s.ids.size)) s.selected = null
    s.mode = 'move'
    drag = {
      ...base,
      t: 'marquee',
      previous,
      baseIds: s.ids,
      baseDividers: s.dividerSelection,
      guidesOnly,
    }
    overlay()
    panels()
  }
  function startTransform(base, handle) {
    const items = selectedItems(s)
    const i = items[0]
    if (!i) return
    if (!handle) stage.classList.add('moving-selection')
    drag = {
      ...base,
      before: s.doc,
      t: handle?.t || 'move',
      i,
      handle,
      originals: items.map((item) => [item, matrix(item)]),
      dividerPaths: s.dividerSelection.length ? s.currentLayer.dividers : null,
    }
  }
  function selectAt(e, base, handle, tap = false) {
    const { p } = base
    const inFrame = !tap && !handle && !e.shiftKey && guides.insideFrame(p)
    // Defer picking until release so dragging across gaps or background paint
    // can move a selection without first changing its members.
    if (inFrame && (s.dividerSelection.length || s.ids.size > 1)) {
      drag = { t: 'frame', event: e, base }
      return
    }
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
    // Shift still selects painted artwork underneath a guide.
    const painted = () => hit(s.doc, p, s.pin, false, 4 / view.s, true)
    const underneath = !handle && e.shiftKey ? painted() : null
    const dividerIndex =
      !handle && !underneath && !(e.shiftKey && s.ids.size)
        ? sketch.hit(p, e.pointerType === 'touch' ? 15 : 7)
        : -1
    if (dividerIndex >= 0) {
      if (e.shiftKey) {
        const indices = new Set(s.dividerSelection.map((item) => item.index))
        if (!indices.delete(dividerIndex)) indices.add(dividerIndex)
        selectDividers(s, [...indices])
        overlay()
        panels()
        return
      }
      if (!s.dividerSelection.some((item) => item.index === dividerIndex))
        selectDividers(s, [dividerIndex], 'nodes')
      else s.nodeEdit?.selected.clear()
      overlay()
      panels()
    } else if (!handle) {
      const found = e.shiftKey ? underneath : painted()
      if (
        !e.shiftKey &&
        isNodeMode(s.mode) &&
        s.nodeEdit &&
        (found?.i === selected() || nearSegment(e))
      ) {
        s.nodeEdit.selected.clear()
        overlay()
        panels()
        return
      }
      if (!found) {
        // With one painted item, honor any other object visible through a hole first.
        if (inFrame) {
          drag = { t: 'frame', event: e, base }
          return
        }
        if (!tap) return startMarquee(base, e.shiftKey)
        s.selected = null
        overlay()
        panels()
        return
      }
      if (e.shiftKey || !s.ids.has(found.i.id)) {
        if (!selectHit(s, found.i, e.shiftKey)) {
          notify('현재 레이어에서 편집할 수 있는 도형을 선택하세요.')
          return
        }
      }
      overlay()
      panels()
      if (e.shiftKey) return
    }
    if (!tap) startTransform(base, handle)
  }
  function down(e) {
    const marker = e.target.closest('[data-origin]')
    if (e.button > 1 || (!marker && ![art, stage, paper].includes(e.target))) return
    e.preventDefault()
    // Dismissing a floating menu must not draw a dot or change the selection.
    if ($('#panel.popover:not([hidden])')) {
      close()
      return
    }
    if (drag && e.pointerType !== 'touch') return
    const floating = s.panel && !$('#inspector').offsetWidth
    if (text.active && !s.picking && e.button === 0) {
      if (floating && s.panel === 'color') {
        close()
        $('#text-editor').focus({ preventScroll: true })
        return
      }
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
    if (s.picking === 'dividers' && e.button === 0 && !space) {
      s.picking = false
      notify('')
      startMarquee(base, e.shiftKey, true)
      return
    }
    if (s.picking === 'area' && e.button === 0 && !space) {
      notify('')
      drag = { ...base, t: 'area' }
      return
    }
    if (s.picking === 'node' && e.button === 0 && !space) {
      drag = { ...base, t: 'insert' }
      return
    }
    const origin =
      s.sym &&
      e.button === 0 &&
      !space &&
      !s.hand &&
      ((settingOrigin && (e.target === art || marker)) ||
        (s.panel === 'sym' && dist(p, s.center) * view.s <= (e.pointerType === 'touch' ? 22 : 14)))
    const placeText = s.panel === 'tool' && s.tool === 'text' && e.target === art
    if (floating && e.button === 0 && !space && !s.picking && !placeText) {
      // A tap only dismisses the panel. Keep the press for a possible drag or pinch,
      // without starting a stroke, changing the selection or creating an undo step.
      close()
      drag = { t: 'dismiss', event: e, base, origin }
      return
    }
    if (s.panel && !origin && (floating || !['tool', 'layers'].includes(s.panel))) close()
    begin(e, base, origin)
  }
  function begin(e, base, origin) {
    const { p } = base
    if (origin) {
      drag = { ...base, t: 'origin', previous: s.symOrigin }
      if (s.picking === 'origin') moveOrigin(p)
      return
    }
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
    if (s.tracing) {
      s.traceHit = sketch.traceAt(p, e.pointerType === 'touch' ? 15 : 9)
      drag = { ...base, t: 'trace', source: s.traceHit }
      overlay()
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
    if (s.tool === 'transform') return selectAt(e, base, guides.handleAt(p, e.pointerType))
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
      ((e.target === art && s.tool === 'eraser' && s.eraseMode === 'stroke') ||
        (e.pointerType === 'touch' && drag?.t === 'touch')) &&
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
      if (e.target === art && s.tool === 'transform' && !space && !s.hand && !s.picking)
        guides.hover(p, e.shiftKey)
      if (s.tracing && !drag && !pinch) {
        const found = e.target === art && !space && !s.hand && !s.picking ? sketch.traceAt(p) : null
        if (s.traceHit?.layer !== found?.layer || s.traceHit?.index !== found?.index) {
          s.traceHit = found
          overlay()
        }
        return
      }
      if ((s.curve || (s.sketching && !s.eraseDivider)) && !drag && !pinch) {
        const hover = e.target === art && !space && !s.hand && !s.picking
        const previous = s.dividerSnapPoint
        s.dividerSnapPoint = null
        const q = hover && s.sketching && layerEditable(s.currentLayer) ? snapPoint(s, p) : p
        if (s.curve) s.curve.hover = hover ? q : null
        else if (!previous && !s.dividerSnapPoint) return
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
    if (drag?.t === 'dismiss') {
      const { event, base, origin } = drag
      if (dist(point(e), base.start) <= (event.pointerType === 'touch' ? 8 : 4)) return
      drag = null
      begin(event, base, origin)
    }
    if (drag?.t === 'frame') {
      const { base, event } = drag
      if (dist(point(e), base.start) < (event.pointerType === 'touch' ? 6 : 3)) return
      drag = null
      startTransform(base)
    }
    if (!drag) return
    const { t } = drag
    if (t === 'bezier') return curve.handle(p, drag.rawStart)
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
    if (t === 'insert' || t === 'trace') return
    if (t === 'marquee' || t === 'area') {
      s.marquee = { a: drag.p, b: p }
      overlay()
      return
    }
    if (t === 'text') return text.preview(drag.p, p)

    if (t === 'delete' || t === 'pen') drawing.move(drag, e, p)
    else transform(s, drag, p, e)
    if (!drag.dividerPaths) paint()
    if (s.tool === 'transform') overlay()
  }
  function cancel() {
    stage.classList.remove('moving-selection')
    s.dividerSnapPoint = null
    if (drag?.t === 'fill') fill.clear()
    if (drag?.t === 'sketch' || drag?.t === 'trace') sketch.clear()
    s.transformGuide = null
    if (drag?.t === 'bezier' && s.curve) curve.undo()
    if (drag?.t === 'area') {
      s.marquee = null
      s.picking = false
    }
    if (drag?.t === 'origin') s.symOrigin = drag.previous
    if (drag?.t === 'marquee') {
      Object.assign(s, drag.previous)
      s.marquee = null
      panels()
    }
    if (drag?.t === 'text') text.clearPreview()
    if (drag?.before && drag.before === s.doc) {
      s.doc = restoreGesture()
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
    if (!pointers.delete(e.pointerId)) return
    stage.classList.remove('moving-selection')
    if (!pointers.size) pinch = null
    if (drag?.t === 'dismiss') {
      drag = null
      return
    }
    if (!drag) return
    s.dividerSnapPoint = null
    s.transformGuide = null
    sound.end()
    if (e.type === 'pointercancel') {
      cancel()
      return
    }
    if (drag.t === 'frame') {
      const { event, base } = drag
      drag = null
      selectAt(event, base, null, true)
      return
    }
    if (drag.t === 'bezier') {
      curve.handle(coords(e), drag.rawStart)
    } else if (drag.t === 'trace') {
      s.traceHit = null
      const source = drag.source
      sketch.trace(source ? [source.layer.dividers[source.index]] : [])
      overlay()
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
      selectBox(s, drag.p, coords(e), drag.baseIds, drag.baseDividers, drag.guidesOnly)
      s.marquee = null
      overlay()
      panels()
    } else if (drag.t === 'text') text.place(drag.p, coords(e))
    else if (drag.t === 'sketch') sketch.up(drag, coords(e), e.shiftKey)
    else if (drag.t === 'fill') fill.up(drag, coords(e))
    else if (drag.t === 'touch') {
      cursor.style.display = 'none'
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
      if (drag.t === 'move') guides.hover(coords(e), e.shiftKey)
    }
    drag = null
  }
  stage.addEventListener('pointerdown', down)
  stage.addEventListener('pointerdown', drawingCursor.start)
  stage.addEventListener('pointermove', move)
  stage.addEventListener('pointerup', up)
  stage.addEventListener('pointerup', drawingCursor.resume)
  stage.addEventListener('pointercancel', up)
  art.addEventListener('pointerleave', () => {
    cursor.style.display = 'none'
    if (!drag && (s.dividerSnapPoint || s.traceHit)) {
      s.traceHit = null
      s.dividerSnapPoint = null
      overlay()
    }
  })
  stage.addEventListener('dblclick', (e) => {
    if (
      s.tool === 'transform' &&
      !space &&
      !s.hand &&
      !s.picking &&
      s.dividerSelection.length > 1 &&
      (e.target === art || e.target === stage)
    ) {
      const index = sketch.hit(coords(e))
      if (index >= 0) {
        selectDividers(s, [index], 'nodes')
        overlay()
        panels()
      }
      return
    }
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
      s.mode = 'nodes'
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
    close,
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
