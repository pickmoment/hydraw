import { matrix } from '../scene/model.js'
import { edgeScale } from '../effects/edges.js'
import { hit } from '../scene/hit-test.js'
import { layerEditable } from '../scene/hierarchy.js'
import { setFaceStyle } from '../scene/regions.js'
import { escape as esc } from '../shared/escape.js'
import { dist } from './coordinates.js'
import { createGapCheck } from './gap-check.js'

function endpoints(face) {
  if (!face) return
  const { i, index } = face
  const g = (index == null ? i : i.patches?.[index])?.gradient
  if (g?.x1 == null) return
  const m = matrix(i)
  return [m.transformPoint({ x: g.x1, y: g.y1 }), m.transformPoint({ x: g.x2, y: g.y2 })]
}

export function fillGuide(s, px) {
  if (s.fillCheck) return s.fillCheck.guide(px)
  let html = ''
  const dot = (p, kind, color = 'white') =>
    `<circle data-fill-handle="${kind}" cx="${p.x}" cy="${p.y}" r="${px * 5}" fill="${esc(color)}" stroke="#3356cc" stroke-width="${px * 1.6}"/>`
  const axis = s.gradientDraft ?? endpoints(s.fillFace)
  if (axis) {
    const [a, b] = axis
    const d = `M${a.x} ${a.y}L${b.x} ${b.y}`
    html += `<path d="${d}" stroke="white" stroke-width="${px * 3}"/><path d="${d}" stroke="#3356cc" stroke-width="${px * 1.5}"/>`
    if (s.fillStyle.type === 'radial')
      html += `<circle cx="${a.x}" cy="${a.y}" r="${dist(a, b)}" fill="none" stroke="#3356cc" stroke-width="${px}" stroke-dasharray="${px * 4} ${px * 3}"/>`
    html += dot(a, 'start', s.color) + dot(b, 'end', s.fillStyle.end)
  }
  return html
}

export function createFill(s, { drawing, overlay, panels, paint, commit, notify, refreshPalette }) {
  function clear() {
    s.fillCheck?.remove()
    s.fillFace = s.gradientDraft = null
  }
  function checkArea() {
    clear()
    s.picking = s.hand = false
    s.fillCheck = createGapCheck(s, { commit, notify, overlay, panels })
    notify('')
    overlay()
    panels()
  }
  function editableFace() {
    const face = s.fillFace
    if (face && s.doc.layers.some((l) => layerEditable(l, s.pin) && l.items.includes(face.i)))
      return face
    s.fillFace = null
  }
  function updateStyle(save = false) {
    const face = editableFace()
    const axis = endpoints(face)
    if (!face || (!axis && s.fillStyle.type !== 'solid')) return
    setFaceStyle(face, s.color, s.fillStyle, ...(axis ?? []))
    if (save) commit()
    else {
      paint()
      overlay()
    }
  }
  function selectGradient(p) {
    const found = hit(s.doc, p, s.pin, false, 0)
    if (found?.paint.gradient?.x1 == null) {
      notify('면 안에서 드래그해 그라데이션의 시작점과 끝점을 정하세요.')
      return
    }
    const {
      i,
      paint: { index },
    } = found
    s.fillFace = { i, index }
    const target = index == null ? i : i.patches[index]
    const { type, end, startAlpha = 1, endAlpha = 1 } = target.gradient
    s.color = target.fill
    Object.assign(s.fillStyle, {
      type,
      end,
      startAlpha,
      endAlpha,
      overpaint: target.coatOpacity != null,
      coatOpacity: target.coatOpacity ?? s.fillStyle.coatOpacity,
      medium: target.medium ?? 'plain',
      strength: target.strength ?? 0.7,
      fade: (target.fade ?? 0) * edgeScale(i),
      edgeAlpha: target.edgeAlpha ?? 0,
      offset: target.offset ?? 0,
    })
    refreshPalette()
  }
  function down(base) {
    if (s.fillCheck) return { ...base, t: 'fill', check: s.fillCheck }
    const near = (p) => dist(base.p, p) * s.view.s < 10
    const drag = { ...base, t: 'fill' }
    if (s.fillStyle.type !== 'solid') {
      const axis = endpoints(editableFace())
      const handle = axis?.findIndex(near) ?? -1
      if (handle >= 0) {
        drag.handle = handle
        drag.before = s.doc
        s.gradientDraft = axis
      } else {
        clear()
        s.gradientDraft = [base.p, base.p]
      }
    }
    overlay()
    return drag
  }
  function move(drag, p) {
    if (s.gradientDraft) {
      s.gradientDraft[drag.handle ?? 1] = p
      if (drag.handle != null && s.fillFace && dist(...s.gradientDraft) * s.view.s >= 3) {
        setFaceStyle(s.fillFace, s.color, s.fillStyle, ...s.gradientDraft)
        paint()
      }
    } else return
    overlay()
  }
  function up(drag, p) {
    if (drag.check) {
      if (drag.check === s.fillCheck && dist(drag.p, p) * s.view.s < 10) drag.check.tap(drag.p)
      return
    }
    move(drag, p)
    const tap = dist(drag.p, p) * s.view.s < 3
    if (s.gradientDraft) {
      const [a, b] = s.gradientDraft
      s.gradientDraft = null
      if (drag.handle != null) {
        commit()
      } else if (tap) selectGradient(p)
      else drawing.flood(a, b)
      panels()
    } else {
      const editing = !!s.fillFace
      s.fillFace = null
      drawing.flood(drag.p)
      if (editing || s.fillFace) panels()
    }
    overlay()
  }
  return { down, move, up, clear, updateStyle, checkArea }
}
