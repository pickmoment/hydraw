import { editablePath, nearestSegment, nodesPath } from '../geometry/curves.js'
import { reducePoints, smoothNodes } from '../geometry/common.js'
import { matrix, transformDivider } from '../scene/model.js'
import { hit } from '../scene/hit-test.js'
import { layerEditable } from '../scene/hierarchy.js'
import { setFaceStyle } from '../scene/regions.js'
import { escape as esc } from '../shared/escape.js'
import { dist } from './coordinates.js'

function endpoints(face) {
  if (!face) return
  const { i, index } = face
  const g = (index == null ? i : i.patches?.[index])?.gradient
  if (g?.x1 == null) return
  const m = matrix(i)
  return [m.transformPoint({ x: g.x1, y: g.y1 }), m.transformPoint({ x: g.x2, y: g.y2 })]
}

export function fillGuide(s, px) {
  const paths = s.doc.dividers ?? []
  let html = ''
  const dot = (p, kind, color = 'white') =>
    `<circle data-fill-handle="${kind}" cx="${p.x}" cy="${p.y}" r="${px * 5}" fill="${esc(color)}" stroke="#3356cc" stroke-width="${px * 1.6}"/>`
  const divider = (d) =>
    `<path data-divider="" d="${esc(d)}" fill="none" stroke="#089bd9" stroke-opacity=".9" stroke-width="${px * 1.8}" stroke-dasharray="${px * 6} ${px * 4}" stroke-linecap="round"/>`
  if (s.showDividers || s.fillMode !== 'paint') {
    for (const [j, d] of paths.entries())
      if (!s.erasedDividers?.has(j) && !(s.dividerDraft && s.dividerEdit?.index === j))
        html += divider(d)
    if (s.dividerDraft) html += divider(s.dividerDraft)
    if (s.dividerEdit) for (const n of s.dividerEdit.contour.nodes) html += dot(n, 'node')
  }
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

export function createFill(
  s,
  { drawing, curve, overlay, panels, paint, commit, notify, refreshPalette },
) {
  function clear() {
    s.fillFace = s.gradientDraft = s.dividerEdit = s.dividerDraft = s.erasedDividers = null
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
    if (!axis) return
    setFaceStyle(face, s.color, s.fillStyle, ...axis)
    if (save) commit()
    else {
      paint(true)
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
      pattern: target.pattern ?? 'none',
      strength: target.strength ?? 0.5,
    })
    refreshPalette()
  }
  function down(base) {
    const near = (p) => dist(base.p, p) * s.view.s < 10
    const drag = { ...base, t: 'fill', mode: s.fillMode }
    if (s.fillMode === 'divide') {
      const node = s.dividerEdit?.contour.nodes.find(near)
      if (node) return { ...drag, node, original: { ...node } }
      clear()
      if (s.dividerMode === 'bezier') return curve.down(base)
      drag.points = [base.p]
    } else if (s.fillMode === 'erase') {
      s.erasedDividers = new Set()
      move(drag, base.p)
    } else if (s.fillStyle.type !== 'solid') {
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
    if (drag.mode === 'divide') {
      if (drag.node) {
        const n = drag.original
        const dx = p.x - drag.p.x,
          dy = p.y - drag.p.y
        Object.assign(drag.node, {
          x: n.x + dx,
          y: n.y + dy,
          inX: n.inX + dx,
          inY: n.inY + dy,
          outX: n.outX + dx,
          outY: n.outY + dy,
        })
        s.dividerDraft = nodesPath([s.dividerEdit.contour])
      } else if (s.dividerMode === 'line') {
        s.dividerDraft = nodesPath([{ nodes: [drag.p, p] }])
      } else {
        if (dist(p, drag.points.at(-1)) * s.view.s >= 1) drag.points.push(p)
        const closed = drag.points.length > 4 && dist(drag.p, p) * s.view.s < 8
        const simple = reducePoints(drag.points, 1 / s.view.s)
        if (closed && simple.length > 3) simple.pop()
        s.dividerDraft = nodesPath([{ nodes: smoothNodes(simple, 0.8, closed), closed }])
      }
    } else if (drag.mode === 'erase') {
      const start = drag.last ?? drag.p
      const steps = Math.max(1, Math.ceil((dist(start, p) * s.view.s) / 8))
      for (const [j, d] of (s.doc.dividers ?? []).entries()) {
        if (s.erasedDividers.has(j)) continue
        for (let k = 1; k <= steps; k++) {
          const q = {
            x: start.x + ((p.x - start.x) * k) / steps,
            y: start.y + ((p.y - start.y) * k) / steps,
          }
          if (nearestSegment({ d }, q, 9 / s.view.s)) {
            s.erasedDividers.add(j)
            break
          }
        }
      }
      drag.last = p
    } else if (s.gradientDraft) {
      s.gradientDraft[drag.handle ?? 1] = p
      if (drag.handle != null && s.fillFace && dist(...s.gradientDraft) * s.view.s >= 3) {
        setFaceStyle(s.fillFace, s.color, s.fillStyle, ...s.gradientDraft)
        paint(true)
      }
    } else return
    overlay()
  }
  function up(drag, p) {
    move(drag, p)
    const paths = s.doc.dividers ?? []
    const tap = dist(drag.p, p) * s.view.s < 3
    if (drag.mode === 'divide') {
      if (drag.node) s.doc.dividers = paths.with(s.dividerEdit.index, s.dividerDraft)
      else if (tap && (drag.points?.length ?? 0) < 5) {
        const index = paths.findLastIndex((d) => nearestSegment({ d }, p, 9 / s.view.s))
        if (index >= 0) s.dividerEdit = { index, contour: editablePath(paths[index])[0] }
      } else {
        const copies = drawing.matrices().map((m) => transformDivider(s.dividerDraft, m))
        s.doc.dividers = [...paths, ...copies]
      }
      s.dividerDraft = null
      commit()
    } else if (drag.mode === 'erase') {
      s.doc.dividers = paths.filter((_, i) => !s.erasedDividers.has(i))
      clear()
      commit()
    } else if (s.gradientDraft) {
      const [a, b] = s.gradientDraft
      s.gradientDraft = null
      if (drag.handle != null) {
        commit()
      } else if (tap) selectGradient(p)
      else drawing.flood(a, b)
      panels()
    } else drawing.flood(drag.p)
    overlay()
  }
  return { down, move, up, clear, updateStyle }
}
