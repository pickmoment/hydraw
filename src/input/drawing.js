import { hit, refresh, id, values, resolveFillReference, fillAt } from '../scene/index.js'
import { sound } from '../audio/sound.js'
import { layerEditable, sceneHierarchy } from '../scene/hierarchy.js'
import { clamp, dist } from './coordinates.js'
import { primitivePath } from '../geometry/primitive.js'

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
        if (end && !s.fillFace) s.fillFace = face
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

  function blobTarget(layer) {
    const { byId } = sceneHierarchy(s.doc)
    return layer.items.findLast(
      (b) =>
        b.balls &&
        !b.m &&
        byId.get(b.id)?.root.type !== 'group' &&
        (s.sub || (!b.cuts && !b.gradient && b.fill === s.color)),
    )
  }

  function blobBalls(p) {
    return matrices().map((m) => {
      const q = m.transformPoint(p)
      // All stamp shapes are symmetric about their local vertical axis.
      const angle = (Math.atan2(-m.c, m.d) * 180) / Math.PI
      return {
        x: q.x,
        y: q.y,
        r: s.blob / 2,
        shape: s.shape,
        subtract: s.sub,
        ...(angle ? { angle } : {}),
      }
    })
  }

  function begin(e, base, before) {
    const { p } = base
    let drag
    const autoErase = s.tool === 'eraser' && !s.pin
    const first = autoErase && hit(s.doc, p)?.l
    const l = first || activeLayer()
    if (!writable(l)) return
    if (s.tool === 'blob' && s.primitive) {
      const d = primitivePath(s.primitive, p, s.blob / 2, s.blob / 2, s.sides)
      const items = matrices().map((m, j) => ({
        id: id(),
        fill: s.color,
        d,
        ...(j ? { m: values(m) } : {}),
      }))
      l.items.push(...items)
      s.selected = items[0].id
      return { ...base, before, t: 'blob', items }
    }
    if (s.tool === 'blob') {
      let i = blobTarget(l)
      if (s.sub && !i) {
        notify('먼저 같은 레이어에 도형 브러시로 그려 주세요.')
        return
      }
      if (!i) {
        i = { id: id(), fill: s.color, balls: [], blend: s.blend, roundness: s.roundness }
        l.items.push(i)
      }
      const balls = blobBalls(p)
      i.balls.push(...balls)
      refresh(i)
      drag = { ...base, before, t: 'blob', i, balls }
      s.selected = i.id
    } else {
      drag = { ...base, before, t: 'pen', lastTime: e.timeStamp, last: p }
      const erase = s.tool === 'eraser'
      const items = matrices().map((m, k) => {
        const i = {
          id: id(),
          points: [sample(e, p, base.time)],
          ...(erase ? { size: s.eraser, smoothing: 0.55, tip: 'round' } : s.pen),
          fill: erase ? '#000000' : s.color,
        }
        if (k) i.m = values(m)
        refresh(i)
        if (!erase) l.items.push(i)
        return i
      })
      drag.items = items
      if (erase) {
        s.eraserPreview = { layer: l, items }
        drag.eraser = s.eraserPreview
        drag.seekLayer = autoErase && !first
      }
      s.selected = erase ? null : items[0].id
      if (!erase) sound.start()
    }
    return drag
  }

  function move(drag, e, p) {
    const { t, i } = drag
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
          if (e.shiftKey) {
            const angle =
              (Math.round((Math.atan2(q.y - pts[0].y, q.x - pts[0].x) * 12) / Math.PI) * Math.PI) / 12
            const r = dist(q, pts[0])
            q.x = pts[0].x + r * Math.cos(angle)
            q.y = pts[0].y + r * Math.sin(angle)
          }
          pts[1] = sample(pe, q, drag.time)
        } else if (dist(q, pts.at(-1)) > 0.65) pts.push(sample(pe, q, drag.time))
      }
      const head = drag.items[0]
      refresh(head)
      for (const item of drag.items) {
        item.points = pts
        if (head.spine) item.spine = head.spine
        item.d = head.d
      }
      sound.move(dist(p, drag.last) / Math.max(1, e.timeStamp - drag.lastTime))
      drag.lastTime = e.timeStamp
      drag.last = p
    } else if (t === 'blob') {
      const r = dist(p, drag.p)
      if (drag.items) {
        const useDefault = r <= 4 / view.s
        const radius = useDefault
          ? s.blob / 2
          : s.primitive === 'rect'
            ? Math.max(Math.abs(p.x - drag.p.x), Math.abs(p.y - drag.p.y))
            : r
        const rect = s.primitive === 'rect' && !useDefault && !e.shiftKey
        const rx = rect ? Math.max(0.5, Math.abs(p.x - drag.p.x)) : radius
        const ry = rect ? Math.max(0.5, Math.abs(p.y - drag.p.y)) : radius
        const d = primitivePath(s.primitive, drag.p, rx, ry, s.sides)
        for (const item of drag.items) item.d = d
        return
      }
      if (r > 4 / view.s) for (const b of drag.balls) b.r = clamp(r, 3, 1000)
      refresh(i)
    }
  }
  return { begin, move, flood, removeAt, blobTarget, blobBalls, matrices }
}
