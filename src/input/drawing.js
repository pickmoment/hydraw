import { hit, refresh, id, values, resolveFillReference, fillAt } from '../scene/index.js'
import { eraserPath } from '../geometry/stroke.js'
import { createPenPreview } from '../geometry/pen.js'
import { sound } from '../audio/sound.js'
import { layerEditable } from '../scene/hierarchy.js'
import { dist } from './coordinates.js'
import { ruledLine } from './perspective.js'

export function createDrawing({ state: s, stage, activeLayer, commit, notify, coords }) {
  const view = s.view
  function matrices() {
    const list = [new DOMMatrix()]
    if (!s.sym) return list
    const { x, y } = s.center
    const origin = new DOMMatrix().translate(x, y)
    for (let j = 1; j < s.rays; j++) {
      // Reflect in the rotated axis for two halves. With more divisions
      // the first mark stays under the pointer and rotations are relative.
      const copy =
        s.rays === 2 ? origin.rotate(2 * s.symAngle).scale(-1, 1) : origin.rotate((360 * j) / s.rays)
      list.push(copy.translate(-x, -y))
    }
    return list
  }
  function writable(l) {
    if (!l || !layerEditable(l)) {
      notify('레이어를 표시하고 잠금과 불투명도를 확인해 주세요.')
      return false
    }
    return true
  }
  // A drag, including every symmetry copy, is a single undoable application.
  function flood(drag, samples, end) {
    const destination = activeLayer()
    const reference = (drag.reference ??= resolveFillReference(
      s.doc,
      destination,
      s.fillReference,
      s.fillBoundary,
    ))
    if (reference.warning) {
      drag.warning = reference.warning
      return false
    }
    const copies = (drag.copies ??= matrices())
    const points = samples.flatMap((p) =>
      copies.map((m) => {
        const point = m.transformPoint(p)
        point.copy = m
        if (end) point.end = m.transformPoint(end)
        return point
      }),
    )
    const result = fillAt(
      s.doc,
      reference,
      destination,
      points,
      s.color,
      reference.sources.length ? s.gap : 0,
      drag.sweep ? { ...s.fillStyle, protectLines: true } : s.fillStyle,
      (face, point) => {
        face.copy = point?.copy
        drag.faces.push(face)
      },
      drag.visited,
    )
    if (result !== undefined) {
      if (result) drag.warning = result
      return false
    }
    drag.applied = true
    return true
  }
  function finishFill(drag) {
    if (!drag.applied) {
      if (drag.warning) notify(drag.warning)
      return
    }
    const p = drag.p
    s.fillFace = drag.faces[0] ?? null
    s.fillFaces = drag.faces
    commit()
    sound.pop()
    const el = document.createElement('div')
    el.style.cssText =
      'position:absolute;pointer-events:none;width:24px;height:24px;border-radius:50%;border:2px solid white;box-shadow:0 0 0 3px ' +
      s.color +
      ';left:' +
      (view.x + p.x * view.s - 12) +
      'px;top:' +
      (view.y + p.y * view.s - 12) +
      'px'
    stage.append(el)
    el.animate([{ transform: 'scale(.3)' }, { transform: 'scale(3)', opacity: 0 }], 350).onfinish = () =>
      el.remove()
  }
  function sample(e, p, startTime) {
    return {
      ...p,
      p: e.pointerType === 'pen' ? e.pressure || 0.05 : 0.5,
      tiltX: e.tiltX || 0,
      tiltY: e.tiltY || 0,
      t: Math.round(e.timeStamp - startTime),
    }
  }
  function removeAt(p) {
    const target = hit(s.doc, p, s.pin)
    if (target?.i.wash) {
      notify('화실에서 칠한 부분은 부분 지우개나 수채화의 휴지로 지워 주세요.')
      return
    }
    if (target && (!s.editingSelection || s.ids.has(target.i.id)))
      target.l.items.splice(target.l.items.indexOf(target.i), 1)
  }

  function updateStroke({ items, eraser, assist }, preview) {
    const head = items[0]
    if (eraser) head.d = eraserPath(head.points, head.size)
    else if (preview) Object.assign(head, preview)
    else {
      if (assist?.spine) head.spine = assist.spine()
      refresh(head)
    }
    for (let index = 1; index < items.length; index++) {
      const item = items[index]
      if (head.spine) item.spine = head.spine
      item.d = head.d
    }
  }

  function finish(drag) {
    if (drag.eraser) {
      drag.eraser.update?.()
      s.eraserPreview = null
      return
    }
    s.penPreview = null
    // Even if pointerup beats the next frame, always commit from all source samples.
    updateStroke(drag)
  }

  function begin(e, base, before) {
    const { p } = base
    const l = activeLayer()
    if (!writable(l)) return
    const drag = { ...base, before, t: 'pen', lastTime: e.timeStamp, last: p }
    const erase = s.tool === 'eraser'
    const head = {
      points: [sample(e, base.assist ? base.assist(p) : p, base.time)],
      ...(erase ? { size: s.eraser, edge: s.eraserEdge } : s.pen),
      ...(base.assist && { penMode: base.assist.spine ? 'edited' : 'free' }),
      fill: erase ? '#000000' : s.color,
    }
    const items = matrices().map((m, k) => {
      const item = { ...head, id: id() }
      if (k) item.m = values(m)
      return item
    })
    drag.items = items
    if (erase) {
      s.eraserPreview = { layer: l, items, ids: s.editingSelection ? s.ids : null, update: null }
      drag.eraser = s.eraserPreview
      drag.preview = () => updateStroke(drag)
    } else {
      l.items.push(...items)
      s.penPreview = { layer: l, items, update: null }
      const preview = createPenPreview(head)
      drag.preview = () => updateStroke(drag, preview?.())
    }
    updateStroke(drag)
    if (!s.editingSelection) s.selected = erase ? null : items[0].id
    if (!erase) sound.start()
    return drag
  }

  function move(drag, e, p) {
    const { t } = drag
    if (t === 'delete') removeAt(p)
    if (t === 'pen') {
      const events = e.getCoalescedEvents?.()
      const pts = drag.items[0].points
      const last = pts.at(-1)
      for (const pe of events?.length ? events : [e]) {
        // A touch batch can include aiming motion from before the button press.
        if (pe.timeStamp < drag.time) continue
        const position = pe === e ? p : coords(pe)
        const q = drag.assist ? drag.assist(position) : position
        if (drag.items[0].penMode === 'line') {
          pts[1] = sample(pe, ruledLine(s, pts[0], q, e.shiftKey), drag.time)
        } else if (dist(q, pts.at(-1)) > 0.65) pts.push(sample(pe, q, drag.time))
      }
      const changed = last !== pts.at(-1)
      if (changed) (drag.eraser ?? s.penPreview).update = drag.preview
      sound.move(dist(p, drag.last) / Math.max(1, e.timeStamp - drag.lastTime))
      drag.lastTime = e.timeStamp
      drag.last = p
      return changed
    }
  }
  return { begin, move, finish, flood, finishFill, removeAt, matrices }
}
