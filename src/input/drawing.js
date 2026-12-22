import { hit, mask, refresh, id, colored, values, resolveFillReference, isBlob } from '../scene/index.js'
import { traceFill } from '../geometry/index.js'
import { sound } from '../audio/sound.js'
import { clamp, dist } from './coordinates.js'

export function createDrawing({ state: s, stage, activeLayer, commit, notify, coords }) {
  const view = s.view
  function matrices() {
    const list = [new DOMMatrix()]
    const { width, height } = s.doc
    const centerX = width / 2,
      centerY = height / 2
    if (s.sym === 'mirror') list.push(new DOMMatrix().translate(width, 0).scale(-1, 1))
    if (s.sym === 'radial')
      for (let j = 1; j < s.rays; j++)
        list.push(
          new DOMMatrix()
            .translate(centerX, centerY)
            .rotate((360 * j) / s.rays)
            .translate(-centerX, -centerY),
        )
    return list
  }
  function writable(l) {
    if (!l || l.locked || !l.visible) {
      notify('레이어의 잠금 또는 숨김을 해제해 주세요.')
      return false
    }
    return true
  }
  function flood(p) {
    const destination = activeLayer()
    const reference = s.fillReference
    const { sources, warning } = resolveFillReference(s.doc.layers, destination, reference)
    if (warning) {
      notify(warning)
      return
    }
    // Reference-only modes must not recolor a shape under the pointer, even
    // when a previous fill on the destination spans multiple ink regions.
    const target =
      reference.mode === 'all'
        ? hit(s.doc, p, s.pin, true, 0)
        : reference.mode === 'current'
          ? hit(s.doc, p, destination.id, true, 0)
          : null
    const blob = target && isBlob(target.i)
    const retrace =
      target?.i.rule === 'evenodd' &&
      !target.i.stroke &&
      !target.i.m &&
      sources.some((layer) => layer.items.some(isBlob))
    if (target && !blob && !writable(target.l)) return
    if (target && !blob && !retrace && colored(target.i.fill) && !target.i.points) {
      target.i.fill = s.color
    } else {
      if (!writable(destination)) return
      const boundaries = mask(sources, s.doc)
      let filled = false
      for (const m of matrices()) {
        const q = m.transformPoint(p)
        const region = traceFill(boundaries, q.x, q.y, s.gap)
        if (!region) continue
        const { d, wholeLabel } = region
        const wholeBlob = boundaries.owners[wholeLabel]
        if (wholeBlob && target?.i === wholeBlob && target.l === destination) {
          wholeBlob.fill = s.color
          filled = true
          continue
        }
        // Reuse a matching paint region, but never a boundary object.
        const previous = hit(s.doc, q, destination.id, false, 0)?.i
        if (previous?.rule === 'evenodd' && !previous.stroke && !previous.m && previous.d === d)
          previous.fill = s.color
        else destination.items.push({ id: id(), d, fill: s.color, rule: 'evenodd' })
        filled = true
      }
      if (!filled) {
        if (target?.i.points) target.i.fill = s.color
        else {
          notify('닫힌 영역을 탭하거나 틈새 허용치를 높여 보세요.')
          return
        }
      }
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

  function begin(e, base, before) {
    const { p } = base
    let drag
    const l = s.tool === 'eraser' && !s.pin ? hit(s.doc, p)?.l || activeLayer() : activeLayer()
    if (!writable(l)) return
    if (s.tool === 'blob') {
      let i = [...l.items].reverse().find((b) => b.balls && !b.m && (b.fill === s.color || s.sub))
      if (s.sub && !i) {
        notify('먼저 같은 레이어에 블롭을 그려 주세요.')
        return
      }
      if (!i) {
        i = { id: id(), fill: s.color, balls: [], blend: s.blend, roundness: s.roundness }
        l.items.push(i)
      }
      const balls = matrices().map((m) => {
        const q = m.transformPoint(p)
        return { x: q.x, y: q.y, r: s.blob / 2, shape: s.shape, subtract: s.sub }
      })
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
          size: s[s.tool],
          smoothing: s.smoothing,
          tip: erase ? 'round' : s.tip,
          fill: erase ? '#000000' : s.color,
          erase,
        }
        if (k) i.m = values(m)
        refresh(i)
        l.items.push(i)
        return i
      })
      drag.items = items
      s.selected = items[0].id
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
        if (dist(q, pts.at(-1)) > 0.65) pts.push(sample(pe, q, drag.time))
      }
      const head = drag.items[0]
      refresh(head)
      for (const item of drag.items) {
        item.points = pts
        item.d = head.d
      }
      sound.move(dist(p, drag.last) / Math.max(1, e.timeStamp - drag.lastTime))
      drag.lastTime = e.timeStamp
      drag.last = p
    } else if (t === 'blob') {
      const r = dist(p, drag.p)
      if (r > 4 / view.s) for (const b of drag.balls) b.r = clamp(r, 3, 1000)
      refresh(i)
    }
  }
  return { begin, move, flood, removeAt }
}
