import { matrix } from '../scene/index.js'
import { sound } from '../audio/sound.js'
import { point, mid, dist, clamp } from './coordinates.js'
import { createGuides } from './guides.js'
import { createDrawing } from './drawing.js'
import { createWatercolor } from '../watercolor/studio.js'
import { createFill } from './fill.js'
import { createSketch } from './sketch.js'
import { sketchBar } from './sketch-bar.js'
import { usingRuler, rulerHit } from './sketch-ruler.js'
import { createSelection } from './selection.js'
import { startTouch, moveTouch } from './touch.js'
import { createBezier } from './bezier.js'
import { createDrawingCursor } from './drawing-cursor.js'
import { createFingerInput } from './finger.js'
import { finishErase } from '../scene/erase.js'
import { layerEditable, pruneGroups } from '../scene/hierarchy.js'
import { transform } from './transform.js'
import { bindKeyboard } from './keyboard.js'
import { createViewport } from './viewport.js'
import { createTextEditor } from '../text/editor.js'
import { corners, selectedItems, selectDividers } from '../scene/selection.js'
import { snapPoint } from '../geometry/divider-snap.js'
import { guideAssist } from '../geometry/divider-section.js'
import { placeVanishingPoint } from './perspective.js'
import { isNodeMode } from '../scene/node-edit.js'
import { mergeDroppedNode } from '../scene/node-merge.js'
import { hit } from '../scene/hit-test.js'
import { toggleFace, paintFaces } from '../scene/selected-paint.js'
import { isPen } from '../scene/source.js'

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
  rails,
  ensureSketchVisible,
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
    keyStroke,
    space = false
  const guides = createGuides({ state: s, guide, art, selected })
  const overlay = () => {
    if (drag?.t !== 'touch' && (s.tool !== 'eraser' || s.eraseMode === 'object'))
      cursor.style.display = 'none'
    wash.guides.update()
    guides.overlay(space)
    updateSketchBar()
    text.layout()
    drawingCursor.update()
    finger.update()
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
  const {
    coords: viewportCoords,
    fit,
    fitPoints,
    zoom,
    layout,
    zoomScale,
    reflow,
    rotate,
  } = createViewport({
    stage,
    paper,
    view,
    getDoc: () => s.doc,
    paint,
    overlay,
  })
  const finger = createFingerInput({
    state: s,
    stage,
    viewportCoords,
    begin: beginTool,
    finish,
    cancel,
    available: () => !space && !s.hand && !s.picking && !text.active && !controller.parts?.armed,
    onAim(e, screen, p, inside, started) {
      if (!started) {
        if (s.tool === 'fill') fill.hover(inside ? p : null)
        else hoverGuides(p, inside, 15)
      }
      touchCursor.track(e, p, drag, { screen, started, inside })
    },
  })
  const { coords } = finger
  const drawing = createDrawing({ state: s, stage, activeLayer, commit, notify, coords })
  const wash = createWatercolor({
    state: s,
    stage,
    coords,
    paper,
    paint,
    commit,
    notify,
    rails,
    panels,
    action,
    overlay,
  })
  const curve = createBezier(s, {
    activeLayer,
    matrices: drawing.matrices,
    overlay,
    panels,
    notify,
    commit,
  })
  const fill = createFill(s, { drawing, overlay, panels, paint, commit, notify, refreshPalette })
  const sketch = createSketch(s, {
    open,
    close,
    drawing,
    curve,
    panels,
    overlay,
    commit,
    activeLayer,
    notify,
    ensureSketchVisible,
  })
  const selection = createSelection(s, {
    art,
    paper,
    stage,
    guides,
    sketch,
    coords,
    selected,
    notify,
    rails,
    overlay,
    panels,
    commit,
  })
  const brushDragging = () =>
    drag?.t === s.tool ||
    drag?.t === 'trace' ||
    (drag?.t === 'bezier' && (s.tool === 'pen' || s.sketching))
  const drawingCursor = createDrawingCursor({
    state: s,
    stage,
    art,
    coords,
    isDrawing: brushDragging,
    navigating: () => space || s.hand || s.picking || s.fillCheck || pinch || drag?.t === 'pan',
    suspended: () =>
      space || s.hand || s.picking || s.fillCheck || (pointers.size > 0 && !brushDragging()),
  })
  const touchCursor = drawingCursor.touch
  const updateSketchBar = sketchBar(s, {
    ...sketch,
    coords: viewportCoords,
    overlay,
    busy: () => !!drag || !!pinch,
  })
  function fitSelection() {
    if (drag || pinch) return
    notify('')
    const items = s.faceSelection
      ? paintFaces(s).map(({ item, source }) => ({ d: source.d, m: item.m }))
      : s.tool === 'transform' || s.editingSelection
        ? selectedItems(s)
        : []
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
  function down(e) {
    const marker = e.target.closest('[data-origin]')
    if (e.button > 1 || (!marker && ![art, stage, paper].includes(e.target))) return
    e.preventDefault()
    if (keyStroke) return
    // Dismissing a floating menu must not draw a dot or change the selection.
    if ($('#studio-media')?.matches(':popover-open')) return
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
      const [a, b] = [...pointers.values()]
      pinch = { d: dist(a, b) || 1, m: mid(a, b), view: { ...view } }
      cancel()
      return
    }
    const p = coords(e),
      base = { p, start: point(e), time: e.timeStamp }
    if (controller.parts.armed && e.target === art && !space && !s.hand && e.button === 0) {
      drag = { t: 'part' }
      controller.parts.preview(p)
      return
    }
    const settingOrigin = s.picking === 'origin'
    if (s.picking === 'vanishing' && e.button === 0 && !space && e.target === art) {
      drag = { ...base, t: 'vanishing', previous: s.perspective }
      placeVanishingPoint(s, p, s.vanishingIndex)
      overlay()
      return
    }
    if (s.picking === 'lasso' && e.button === 0 && !space) {
      s.picking = false
      notify('')
      drag = selection.startMarquee(base, e.shiftKey)
      drag.polygon = [p]
      drag.canOffer = false
      return
    }
    if (s.picking === 'dividers' && e.button === 0 && !space) {
      s.picking = false
      notify('')
      drag = selection.startMarquee(base, e.shiftKey, true)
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
    if (e.pointerType === 'touch' && finger.enabled() && !origin && !pinch) {
      if (s.panel && (floating || !['tool', 'layers'].includes(s.panel))) close()
      finger.track(e)
      return
    }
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
    // Keep empty workspace available for panning while off-canvas artwork
    // uses the same hit testing and selection gestures as the paper.
    const margin =
      e.target !== art &&
      !guides.handles.some((h) => dist(p, h.p) < 12 / view.s) &&
      !(
        s.animation &&
        s.tool === 'transform' &&
        !s.picking &&
        !s.hand &&
        !space &&
        (guides.insideFrame(p) || hit(s.doc, p, null, true, 4 / view.s, true))
      )
    if (e.button === 1 || space || s.hand || margin) {
      // Defer a workspace click until release so panning and pinching keep the current tool.
      const canClick = e.button === 0 && !space && margin
      drag = { ...base, t: 'pan', view: { ...view }, canClick }
      fill.hover(null)
      touchCursor.clear()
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
    beginTool(e, base)
    if (e.pointerType === 'touch') touchCursor.track(e, p, drag)
  }
  function beginTool(e, base) {
    const { p } = base
    if (s.editingProperties || (s.faceSelection && s.tool === 'eraser')) {
      open('tool')
      return
    }
    if (s.tool === 'transform' && s.faceSelection) {
      const found = hit(s.doc, p, s.pin, false, 0)
      if (
        found &&
        !found.i.raster &&
        !isPen(found.i) &&
        !found.paint.stroke &&
        !(found.i.contourFills && found.paint.index == null)
      ) {
        toggleFace(s.faceSelection, found.i.id, found.paint.index ?? -1)
        notify('')
      } else notify('현재 레이어에서 색이 칠해진 면을 눌러 주세요.')
      panels()
      overlay()
      return
    }
    if (s.tool === 'text') {
      drag = { ...base, t: 'text' }
      return
    }
    if (s.tool === 'wash') {
      drag = wash.begin(e, p)
      return
    }
    if (s.tool === 'touch') {
      drag = startTouch(s, p, notify)
      return
    }
    if (s.tracing) {
      const tolerance = e.pointerType === 'touch' ? 15 : 9
      const assist = s.traceStyle === 'assist'
      s.traceHit = sketch.traceAt(p, assist ? 24 : tolerance)
      if (assist) {
        const source = s.traceHit
        s.traceHit = null
        if (source) {
          const adjust = guideAssist(source.layer.dividers, source.index, view.s, s.traceStrength)
          drag = drawing.begin(e, { ...base, assist: adjust }, s.doc)
          if (drag) paint()
        } else notify('따라 그릴 밑그림 선 가까이에서 시작하세요.')
      } else drag = { ...base, t: 'trace', source: s.traceHit, tolerance }
      overlay()
      return
    }
    if (s.sketching) {
      drag = sketch.down({ ...base, tolerance: e.pointerType === 'touch' ? 15 : 9 })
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
      drag = selection.selectAt(e, base, guides.handleAt(p, e.pointerType))
      return
    }
    if (s.tool === 'fill') {
      drag = fill.down(base, e.pointerType === 'touch' && !finger.active)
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
  // Keyboard strokes share the tool lifecycle but never capture a pointer
  // or join the touch/pinch map. Start the stroke clock at keydown.
  function beginKeyStroke(key) {
    if (
      pointers.size ||
      space ||
      s.hand ||
      s.picking ||
      s.fillCheck ||
      s.fillPick ||
      s.editingProperties ||
      controller.parts.armed ||
      s.tool === 'transform' ||
      s.tool === 'text' ||
      $('#panel.popover:not([hidden])')
    )
      return
    const mouse = drawingCursor.mousePosition()
    if (!mouse) return
    key.preventDefault()
    art.focus({ preventScroll: true })
    const e = { ...mouse, timeStamp: key.timeStamp, shiftKey: key.shiftKey }
    beginTool(e, { p: coords(e), start: point(e), time: e.timeStamp })
    if (!drag) return
    keyStroke = e
    drawingCursor.update()
  }
  function endKeyStroke(abort = false) {
    if (!keyStroke) return false
    const last = keyStroke
    keyStroke = null
    if (abort) cancel()
    else {
      finish(last)
      drawingCursor.update()
    }
    return true
  }
  function hoverGuides(p, hover, tolerance) {
    const studioLine =
      s.tool === 'wash' &&
      s.wash.guide === 'line' &&
      s.showDividers &&
      !['tape', 'peel'].includes(s.wash.tip)
    if (s.sketching && s.sketchTask) return
    if (s.tracing || studioLine || (s.sketching && s.sectionEraser)) {
      const found = hover
        ? sketch.traceAt(p, studioLine || (s.tracing && s.traceStyle === 'assist') ? 24 : tolerance)
        : null
      if (
        s.traceHit?.layer !== found?.layer ||
        s.traceHit?.index !== found?.index ||
        s.traceHit?.connected !== found?.connected ||
        s.traceHit?.section !== found?.section
      ) {
        s.traceHit = found
        overlay()
      }
    } else if (usingRuler(s)) {
      const point =
        hover && s.showDividers && layerEditable(s.currentLayer)
          ? rulerHit(s.ruler, p, tolerance, 1 / view.s).point
          : null
      if (!point && !s.rulerPoint) return
      s.rulerPoint = point
      overlay()
    } else if (s.curve || (s.sketching && !s.eraseDivider)) {
      const previous = s.dividerSnapPoint
      s.dividerSnapPoint = null
      const q = hover && s.sketching && layerEditable(s.currentLayer) ? snapPoint(s, p) : p
      if (s.curve) s.curve.hover = hover ? q : null
      else if (!previous && !s.dividerSnapPoint) return
      overlay()
    }
  }
  function move(e) {
    const p = finger.aiming(e) ? finger.track(e) : coords(e)
    if (
      !finger.active &&
      e.target === art &&
      e.pointerType !== 'touch' &&
      s.tool === 'eraser' &&
      s.eraseMode === 'stroke' &&
      !space &&
      !s.hand &&
      !s.picking
    ) {
      const size = s.eraser * view.s
      Object.assign(cursor.style, {
        display: 'block',
        width: size + 'px',
        height: size + 'px',
        left: e.clientX + 'px',
        top: e.clientY + 'px',
      })
    } else cursor.style.display = 'none'
    if (keyStroke) {
      if (e.pointerType === 'mouse' && e.target === art) {
        keyStroke = e
        moveTool(e, p)
      }
      return
    }
    if (controller.parts.armed && !space && !s.hand && !pinch && (!drag || drag.t === 'part')) {
      controller.parts.preview(e.target === art || drag ? p : null)
      return
    }
    if (!pointers.has(e.pointerId)) {
      if (finger.active || e.pointerType === 'touch') return
      if (s.tool === 'fill' && !drag && !pinch)
        fill.hover(e.target === art && !space && !s.hand && !s.picking ? p : null)
      if (e.target === art && s.tool === 'transform' && !space && !s.hand && !s.picking)
        guides.hover(p, e.shiftKey)
      if (!drag && !pinch) hoverGuides(p, e.target === art && !space && !s.hand && !s.picking, 9)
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
    if (touchCursor.direct(e)) touchCursor.track(e, p, drag)
    if (drag?.t === 'frame') {
      const { base, event } = drag
      if (dist(point(e), base.start) < (event.pointerType === 'touch' ? 6 : 3)) return
      drag = selection.startTransform(base)
    }
    if (!drag) return
    moveTool(e, p)
  }
  function moveTool(e, p) {
    const { t } = drag
    if (t === 'bezier') return curve.handle(p, drag.rawStart)
    if (t === 'origin') return moveOrigin(p)
    if (t === 'vanishing') {
      placeVanishingPoint(s, p, s.vanishingIndex)
      overlay()
      return
    }

    if (t === 'pan') {
      if (drag.canClick && dist(point(e), drag.start) <= 4) return
      drag.canClick = false
      view.x = drag.view.x + e.clientX - drag.start.x
      view.y = drag.view.y + e.clientY - drag.start.y
      layout()
      return
    }
    if (t === 'wash') return wash.move(drag, e, p)
    if (t === 'touch') {
      moveTouch(drag, p)
      paint()
      return
    }
    if (t === 'sketch') return sketch.move(drag, p, e.shiftKey)
    if (t === 'fill') return fill.move(drag, p)
    if (t === 'trace' && drag.source?.section) return sketch.previewSection(drag, p)
    if (t === 'insert' || t === 'trace') return
    if (t === 'marquee' || t === 'area') {
      if (drag.canOffer && dist(point(e), drag.start) >= (e.pointerType === 'touch' ? 6 : 3))
        drag.canOffer = false
      if (drag.polygon && dist(drag.polygon.at(-1), p) * view.s >= 2) drag.polygon.push(p)
      s.marquee = { a: drag.p, b: p, polygon: drag.polygon }
      overlay()
      return
    }
    if (t === 'text') return text.preview(drag.p, p)

    if (t === 'pen') {
      if (drawing.move(drag, e, p)) paint(s.penPreview)
      return
    }
    if (t === 'delete') drawing.move(drag, e, p)
    else transform(s, drag, p, e)
    if (!drag.dividerPaths) paint()
    if (s.tool === 'transform') overlay()
  }
  function cancel() {
    keyStroke = null
    touchCursor.clear()
    if (drag?.inspect) notify('')
    fill.hover(null)
    if (finger.active) hoverGuides(null, false, 15)
    finger.reset()
    stage.classList.remove('moving-selection')
    s.dividerSnapPoint = null
    if (drag?.t === 'fill' && !drag.check) fill.clear()
    if (drag?.t === 'sketch' || drag?.t === 'trace') {
      sketch.clear()
      if (drag.node || drag.task) panels()
    }
    s.transformGuide = null
    if (drag?.t === 'bezier' && s.curve) curve.undo()
    if (drag?.t === 'area') {
      s.marquee = null
      s.picking = false
    }
    if (drag?.t === 'origin') s.symOrigin = drag.previous
    if (drag?.t === 'vanishing') {
      s.perspective = drag.previous
      s.picking = false
      notify('')
    }
    if (drag?.t === 'marquee') {
      Object.assign(s, drag.previous)
      s.marquee = null
      panels()
    }
    if (drag?.t === 'text') text.clearPreview()
    if (drag?.t === 'wash') wash.cancel(drag)
    if (drag?.t === 'part') controller.parts.preview(null)
    if (drag?.before && drag.before === s.doc) {
      s.doc = restoreGesture()
      s.nodeEdit = null
      panels()
    }
    s.eraserPreview = null
    s.penPreview = null
    drag = null
    sound.end()
    overlay()
    paint()
  }
  function up(e) {
    if (keyStroke && e.type === 'pointercancel' && e.pointerType === 'mouse') return cancel()
    if (!pointers.delete(e.pointerId)) return
    if (!pointers.size) pinch = null
    if (e.type === 'pointercancel') return cancel()
    finish(e)
    if (finger.aiming(e)) {
      finger.releaseAim()
      fill.hover(null)
      hoverGuides(null, false, 15)
    }
    touchCursor.clear()
  }
  function finish(e) {
    stage.classList.remove('moving-selection')
    if (drag?.t === 'dismiss') {
      drag = null
      return
    }
    if (!drag) return
    s.dividerSnapPoint = null
    s.transformGuide = null
    sound.end()
    if (drag.t === 'part') {
      drag = null
      controller.parts.preview(null)
      controller.parts.place(coords(e))
      return
    }
    if (drag.t === 'frame') {
      const { event, base } = drag
      drag = selection.selectAt(event, base, null, true)
      return
    }
    if (drag.t === 'bezier') {
      curve.handle(coords(e), drag.rawStart)
    } else if (drag.t === 'trace') {
      s.traceHit = null
      const source = drag.source
      if (s.traceStyle === 'section' && !sketch.onSection(drag, coords(e)))
        notify('교차점을 피해 점선을 누르고 강조된 선 위에서 손을 떼세요.')
      else if (source?.connected)
        sketch.trace(source.layer.dividers.filter((_, i) => source.connected.has(i)))
      else sketch.trace(source ? [source.section?.d ?? source.layer.dividers[source.index]] : [])
      overlay()
    } else if (drag.t === 'vanishing') {
      placeVanishingPoint(s, coords(e), s.vanishingIndex)
      s.picking = false
      notify('')
      overlay()
    } else if (drag.t === 'insert') {
      selection.addNode(e, true)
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
      selection.finishMarquee(drag, e)
    } else if (drag.t === 'text') {
      text.place(drag.p, coords(e))
      if (text.active && finger.active) finger.reset()
    } else if (drag.t === 'sketch') sketch.up(drag, coords(e), e.shiftKey)
    else if (drag.t === 'fill') fill.up(drag, coords(e))
    else if (drag.t === 'wash') wash.finish(drag, e, coords(e))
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
      if (
        drag.t === 'node' &&
        drag.lastNodePoint &&
        s.autoMergeNodes &&
        mergeDroppedNode(s.nodeEdit, view.s)
      )
        notify('겹친 노드를 합쳤어요.')
      if (drag.t === 'pen') drawing.finish(drag)
      if (drag.eraser) {
        const layer = drag.eraser.layer
        const count = layer.items.length
        finishErase(layer, drag.items, drag.eraser.ids)
        if (count !== layer.items.length) pruneGroups(s.doc)
      }
      if (drag.t === 'delete') pruneGroups(s.doc)
      if (s.editingSelection && (drag.t === 'delete' || drag.eraser)) {
        s.ids = new Set(s.currentLayer.items.filter((item) => s.ids.has(item.id)).map((item) => item.id))
        if (!s.ids.size) s.selected = null
      }
      commit()
      // A new stroke changes neither the pen settings nor the preset list.
      // Keep the controls (including a partially typed preset name) in place.
      if (drag.t !== 'pen' || s.tool !== 'pen' || (s.panel && s.panel !== 'tool')) panels()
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
  stage.addEventListener('lostpointercapture', (e) => {
    if (pointers.has(e.pointerId) && (drag?.t === 'wash' || finger.aiming(e) || touchCursor.direct(e))) {
      pointers.delete(e.pointerId)
      cancel()
    }
  })
  art.addEventListener('blur', () => endKeyStroke(true))
  art.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && endKeyStroke()) drawingCursor.resume(e)
    if (finger.active) return
    if (!drag && controller.parts.armed) controller.parts.preview(null)
    if (!drag) fill.hover(null)
    cursor.style.display = 'none'
    if (!drag && (s.dividerSnapPoint || s.traceHit || s.rulerPoint || s.curve?.hover)) {
      if (s.curve) s.curve.hover = null
      s.rulerPoint = null
      s.traceHit = null
      s.dividerSnapPoint = null
      overlay()
    }
  })
  stage.addEventListener('dblclick', (e) => {
    if (s.mode === 'warp') return
    if (
      s.tool === 'transform' &&
      !space &&
      !s.hand &&
      !s.picking &&
      s.dividerSelection.length > 0 &&
      s.mode === 'move' &&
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
      if (isNodeMode(s.mode)) return selection.addNode(e, false)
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
      if (keyStroke) return
      if (finger.active || touchCursor.active) cancel()
      fill.hover(null)
      zoom(Math.exp(-e.deltaY * 0.0015), point(e))
    },
    { passive: false },
  )

  const isDragging = () => !!drag || finger.active || touchCursor.active
  bindKeyboard({
    sketch,
    holdEraser() {
      const mouse = drawingCursor.mousePosition()
      sketch.hold(true, mouse && coords(mouse))
    },
    parts: () => controller.parts,
    state: s,
    close,
    text,
    isDragging,
    beginKeyStroke,
    endKeyStroke,
    cancelFillPick: () => fill.pickStyle(s.fillPick),
    setSpace: (value) => {
      space = value
      if (value) fill.hover(null)
    },
    overlay,
    action,
    resetTool,
    tool,
  })
  function interrupt() {
    sketch.hold(false)
    fill.hover(null)
    space = false
    if (isDragging()) cancel()
    pointers.clear()
    pinch = null
    touchCursor.clear()
  }
  window.addEventListener('blur', interrupt)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) interrupt()
    else touchCursor.update()
  })
  window.addEventListener('resize', () => {
    if (keyStroke || finger.active || touchCursor.active) interrupt()
  })
  const controller = {
    coords: viewportCoords,
    isDragging,
    cancelFinger() {
      if (finger.active || touchCursor.active) cancel()
    },
    fit,
    fitPoints,
    fitSelection,
    zoom,
    overlay,
    text,
    curve,
    fill,
    wash,
    sketch,
    reflow,
    rotate,
    updateDrawingCursor: drawingCursor.update,
  }
  return controller
}
