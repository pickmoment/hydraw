import { hit, refresh, id, values, resolveFillReference, fillAt } from '../scene/index.js'
import { eraserPath } from '../geometry/stroke.js'
import { sound } from '../audio/sound.js'
import { layerEditable } from '../scene/hierarchy.js'
import { dist, snapLine } from './coordinates.js'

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
  function flood(p, end) {
    const destination = activeLayer()
    const reference = s.fillReference
    const { sources, warning } = resolveFillReference(s.doc.layers, destination, reference)
    if (warning) {
      notify(warning)
      return
    }
    const result = fillAt(
      s.doc,
      sources,
      destination,
      reference.mode,
      s.pin,
      matrices().map((m) => {
        const point = m.transformPoint(p)
        if (end) point.end = m.transformPoint(end)
        return point
      }),
      s.color,
      s.gap,
      s.fillStyle,
      (face) => {
        s.fillFace ??= face
      },
    )
    if (result) {
      notify(result)
      return
    }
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
    if (target) target.l.items.splice(target.l.items.indexOf(target.i), 1)
  }

  function updateStroke(item, erase) {
    if (erase) item.d = eraserPath(item.points, item.size)
    else refresh(item)
  }

  function begin(e, base, before) {
    const { p } = base
    const autoErase = s.tool === 'eraser' && !s.pin
    const first = autoErase && hit(s.doc, p)?.l
    const l = first || activeLayer()
    if (!writable(l)) return
    const drag = { ...base, before, t: 'pen', lastTime: e.timeStamp, last: p }
    const erase = s.tool === 'eraser'
    const head = {
      points: [sample(e, p, base.time)],
      ...(erase ? { size: s.eraser, edge: s.eraserEdge } : s.pen),
      fill: erase ? '#000000' : s.color,
    }
    updateStroke(head, erase)
    const items = matrices().map((m, k) => {
      const item = { ...head, id: id() }
      if (k) item.m = values(m)
      return item
    })
    if (!erase) l.items.push(...items)
    drag.items = items
    if (erase) {
      s.eraserPreview = { layer: l, items }
      drag.eraser = s.eraserPreview
      drag.seekLayer = autoErase && !first
    }
    s.selected = erase ? null : items[0].id
    if (!erase) sound.start()
    return drag
  }

  function move(drag, e, p) {
    const { t } = drag
    if (t === 'delete') removeAt(p)
    if (t === 'pen') {
      const events = e.getCoalescedEvents?.()
      const pts = drag.items[0].points
      for (const pe of events?.length ? events : [e]) {
        const q = coords(pe)
        // Starting in a gap must not pin the gesture to the default ink
        // layer. The preview never enters the document being queried.
        if (drag.seekLayer) {
          const found = hit(s.doc, q)?.l
          if (found) {
            drag.seekLayer = false
            drag.eraser.layer = found
          }
        }
        if (drag.items[0].penMode === 'line') {
          pts[1] = sample(pe, e.shiftKey ? snapLine(pts[0], q) : q, drag.time)
        } else if (dist(q, pts.at(-1)) > 0.65) pts.push(sample(pe, q, drag.time))
      }
      const head = drag.items[0]
      updateStroke(head, drag.eraser)
      for (let index = 1; index < drag.items.length; index++) {
        const item = drag.items[index]
        if (head.spine) item.spine = head.spine
        item.d = head.d
      }
      sound.move(dist(p, drag.last) / Math.max(1, e.timeStamp - drag.lastTime))
      drag.lastTime = e.timeStamp
      drag.last = p
    }
  }
  return { begin, move, flood, removeAt, matrices }
}
