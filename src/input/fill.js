import { layer, matrix } from '../scene/model.js'
import { edgeScale } from '../effects/edges.js'
import { media, looks } from '../effects/materials.js'
import { hit } from '../scene/hit-test.js'
import { layerEditable } from '../scene/hierarchy.js'
import { setFaceStyle, previewFill } from '../scene/regions.js'
import { resolveFillReference } from '../scene/fill-reference.js'
import { gradientLine, pickerHex } from '../scene/gradient.js'
import { geometry } from '../scene/geometry.js'
import { escape as esc } from '../shared/escape.js'
import { dist } from './coordinates.js'
import { createGapCheck, gapMarkers } from './gap-check.js'
import { checkGaps } from '../geometry/gaps.js'
import { createPaintCheck } from './paint-check.js'

function endpoints(face) {
  if (!face) return
  const { i, index } = face
  const g = (index == null ? i : i.patches?.[index])?.gradient
  if (!g) return
  const m = matrix(i)
  if (g.x1 != null)
    return [m.transformPoint({ x: g.x1, y: g.y1 }), m.transformPoint({ x: g.x2, y: g.y2 })]
  const [x, y, u, v] = gradientLine(geometry(i).inkBounds, g)
  return [
    m.transformPoint({ x, y }),
    m.transformPoint(g.type === 'radial' ? { x: x + u, y } : { x: u, y: v }),
  ]
}

export function fillGuide(s, px) {
  if (s.fillCheck) return s.fillCheck.guide(px)
  let html = s.gapHints ? gapMarkers(s.gapHints, px) : ''
  if (s.fillPreview?.d && s.fillStyle.preview && !s.picking && !s.hand) {
    html += `<path data-fill-preview-area d="${esc(s.fillPreview.d)}" fill="${esc(s.color)}" fill-opacity=".28" fill-rule="evenodd" stroke="#3462cc" stroke-width="${px * 1.4}" stroke-dasharray="${px * 4} ${px * 3}"/>`
  }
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
  let timer, hintTimer
  function clearHints() {
    clearTimeout(hintTimer)
    s.gapHints = null
  }
  function showGaps(drag) {
    const paths = drag.reference?.dividers
    if (!paths?.length || drag.sweep || drag.applied || !layerEditable(s.currentLayer)) return
    const result = checkGaps(s.doc, paths, drag.p)
    if (!result || result.d) return
    const gaps = result.group?.bridges ?? result.gaps
    if (!gaps.length) return
    s.gapHints = gaps
    notify('주황색으로 표시한 틈을 밑그림의 영역 확인에서 연결할 수 있어요.')
    hintTimer = setTimeout(() => {
      clearHints()
      overlay()
    }, 3500)
  }
  function endEdit() {
    s.fillFace = s.gradientDraft = null
    s.fillFaces = []
    s.editingFill = false
  }
  function cancelPreview() {
    clearTimeout(timer)
    s.fillPreview = null
  }
  function hover(p, touchDrag) {
    const visible = !!s.fillPreview
    cancelPreview()
    if (visible) overlay()
    if (!p || s.editingSelection || !s.fillStyle.preview || s.fillCheck || s.fillPick || s.gradientDraft) return
    const doc = s.doc
    const view = { ...s.view }
    timer = setTimeout(
      () => {
        if (
          s.tool !== 'fill' ||
          s.hand ||
          s.picking ||
          s.fillCheck ||
          s.fillPick ||
          !s.fillStyle.preview ||
          doc !== s.doc ||
          view.x !== s.view.x ||
          view.y !== s.view.y ||
          view.s !== s.view.s
        )
          return
        const destination = s.currentLayer
        const reference = resolveFillReference(doc, destination, s.fillReference, s.fillBoundary)
        s.fillPreview = reference.warning
          ? { warning: reference.warning }
          : previewFill(
              doc,
              reference,
              destination,
              p,
              reference.sources.length ? s.gap : 0,
              s.fillStyle,
            )
        const under = hit(doc, p, null, true, 0)?.paint
        if (under) {
          s.fillPreview.color = pickerHex(under.color).toUpperCase()
          s.fillPreview.under = [media[under.medium]?.name, looks[under.look]?.name]
            .filter(Boolean)
            .join(' · ')
        }
        if (touchDrag) {
          touchDrag.inspect = true
          notify(s.fillPreview?.warning || '미리보기 중이에요. 손을 떼고 짧게 누르면 칠해져요.')
        }
        overlay()
      },
      touchDrag ? 460 : 260,
    )
  }
  function clear() {
    clearHints()
    s.fillCheck?.remove()
    cancelPreview()
    endEdit()
    s.fillPick = null
  }
  function addLayer() {
    clear()
    const source = s.currentLayer
    const layers = s.doc.layers
    let index = layers.indexOf(source)
    while (index > 0 && layers[index].clip) index--
    let number = 1
    while (layers.some((l) => l.name === '채색 ' + number)) number++
    const destination = layer('채색 ' + number)
    layers.splice(index, 0, destination)
    s.pin = destination.id
    if (s.fillReference.mode === 'current') {
      s.fillReference.mode = 'custom'
      s.fillReference.ids.clear()
      s.fillReference.ids.add(layers[index + 1].id)
    }
    commit(source.id)
    panels()
    notify('선화 아래에 ' + destination.name + ' 레이어를 추가했어요.')
  }
  function pickStyle(mode) {
    const next = s.fillPick === mode ? null : mode
    clear()
    s.hand = s.picking = false
    s.fillPick = next
    notify(
      !next
        ? ''
        : next === 'edit'
          ? '현재 레이어에서 편집할 면을 누르세요.'
          : '채색 설정을 복사할 면을 누르세요.',
    )
    panels()
    overlay()
  }
  function checkArea() {
    clear()
    s.picking = s.hand = false
    s.fillCheck =
      s.fillBoundary === 'sketch'
        ? createGapCheck(s, { commit, notify, overlay, panels })
        : createPaintCheck(s, { overlay, panels })
    notify('')
    overlay()
    panels()
  }
  function editableFace() {
    const face = s.fillFace
    if (face && s.doc.layers.some((l) => layerEditable(l, s.pin) && l.items.includes(face.i)))
      return face
    endEdit()
  }
  function updateStyle(save = false, draft) {
    const face = editableFace()
    if (!face) return
    const inverse = draft && face.copy?.inverse()
    for (const member of s.fillFaces.length ? s.fillFaces : [face]) {
      let axis = endpoints(member)
      if (draft)
        axis =
          inverse && member.copy
            ? draft.map((p) => member.copy.transformPoint(inverse.transformPoint(p)))
            : draft
      if (!axis && s.fillStyle.type !== 'solid') continue
      setFaceStyle(member, s.color, s.fillStyle, ...(axis ?? []))
    }
    if (save) commit()
    else {
      paint()
      overlay()
    }
  }
  function changeMode(type) {
    s.fillStyle.type = type
    // Only an explicit edit converts a previous fill. Switching tools after
    // painting must leave the last face intact.
    if (!s.editingFill || !editableFace()) clear()
    else if (type === 'solid') updateStyle(true)
    else {
      const { i, index } = s.fillFace
      const { x, y, w, h } = geometry(index == null ? i : i.patches[index]).inkBounds
      const m = matrix(i)
      const center = { x: x + w / 2, y: y + h / 2 }
      const radius = Math.max(1, w / 2)
      updateStyle(true, [
        m.transformPoint(type === 'radial' ? center : { ...center, x: center.x - radius }),
        m.transformPoint({ ...center, x: center.x + radius }),
      ])
    }
    overlay()
  }
  function selectStyle(p, mode) {
    const copy = mode === 'copy'
    const found = hit(s.doc, p, copy ? null : s.pin, copy, 0)
    if (!mode && !found?.paint.gradient) {
      notify('면 안에서 드래그해 그라데이션의 시작점과 끝점을 정하세요.')
      return
    }
    if (
      !found ||
      found.i.raster ||
      (!copy && found.paint.index == null && (found.paint.stroke || found.i.contourFills))
    ) {
      notify(copy ? '복사할 채색 면을 누르세요.' : '현재 레이어에서 편집할 수 있는 채색 면을 누르세요.')
      return
    }
    const {
      i,
      paint: { index },
    } = found
    clear()
    if (!copy) {
      s.fillFace = { i, index }
      s.editingFill = mode === 'edit'
    }
    const target = found.paint
    const { type = 'solid', end = s.fillStyle.end, startAlpha = 1, endAlpha = 1 } = target.gradient ?? {}
    s.color = target.color
    Object.assign(s.fillStyle, {
      type,
      end,
      startAlpha,
      endAlpha,
      overpaint: target.coatOpacity != null,
      coatOpacity: target.coatOpacity ?? s.fillStyle.coatOpacity,
      medium: target.medium ?? 'plain',
      strength: target.strength ?? 0.7,
      grainScale: target.grainScale ?? 1,
      character: target.character ?? 0.5,
      grainAngle: target.grainAngle ?? 0,
      look: target.look ?? 'plain',
      lookStrength: target.lookStrength ?? 0.5,
      fade: (target.fade ?? 0) * edgeScale(i),
      edgeAlpha: target.edgeAlpha ?? 0,
      offset: target.offset ?? 0,
    })
    refreshPalette()
    if (mode) notify(copy ? '채색 설정을 복사했어요.' : '설정을 바꾸면 선택한 면에 적용돼요.')
  }
  function down(base, touch) {
    clearHints()
    cancelPreview()
    if (s.fillCheck) return { ...base, t: 'fill', check: s.fillCheck }
    if (s.fillPick) return { ...base, t: 'fill', pick: s.fillPick }
    const drag = { ...base, t: 'fill', faces: [], visited: new Set(), touch }
    if (s.fillStyle.type !== 'solid') {
      const axis = endpoints(editableFace())
      const nearest = axis && dist(base.p, axis[1]) < dist(base.p, axis[0]) ? 1 : 0
      const handle = axis && dist(base.p, axis[nearest]) * s.view.s < (touch ? 16 : 10) ? nearest : -1
      if (handle >= 0) {
        drag.handle = handle
        drag.before = s.doc
        s.gradientDraft = axis
      } else {
        clear()
        s.gradientDraft = [base.p, base.p]
      }
    } else if (touch) hover(base.p, drag)
    overlay()
    return drag
  }
  function move(drag, p) {
    if (drag.check || drag.pick) return
    if (s.gradientDraft) {
      s.gradientDraft[drag.handle ?? 1] = p
      if (drag.handle != null && s.fillFace && dist(...s.gradientDraft) * s.view.s >= 3) {
        updateStyle(false, s.gradientDraft)
        return
      }
      overlay()
      return
    }
    if (drag.inspect || (dist(drag.p, p) * s.view.s < (drag.touch ? 9 : 5) && !drag.sweep)) return
    cancelPreview()
    if (!s.fillStyle.continuous || s.fillStyle.type !== 'solid') return
    const samples = []
    if (!drag.sweep) {
      drag.sweep = true
      drag.before = s.doc
      drag.last = drag.p
      endEdit()
      samples.push(drag.p)
    }
    // Interpolate sparse mouse events so a fast drag still crosses the
    // intermediate cells. The solver skips regions already visited.
    const start = drag.last
    const length = dist(start, p)
    if (!length && !samples.length) return
    const steps = Math.min(256, Math.ceil((length * s.view.s) / 6))
    for (let i = 1; i <= steps; i++)
      samples.push({
        x: start.x + ((p.x - start.x) * i) / steps,
        y: start.y + ((p.y - start.y) * i) / steps,
      })
    drag.last = p
    if (drawing.flood(drag, samples)) paint()
  }
  function up(drag, p) {
    cancelPreview()
    if (drag.inspect) {
      notify('')
      overlay()
      return
    }
    if (drag.pick) {
      if (drag.pick === s.fillPick) selectStyle(drag.p, drag.pick)
      panels()
      overlay()
      return
    }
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
      } else if (tap) selectStyle(p)
      else {
        drawing.flood(drag, [a], b)
        drawing.finishFill(drag)
      }
      panels()
    } else {
      const editing = !!s.fillFace
      endEdit()
      if (!drag.sweep) drawing.flood(drag, [drag.p])
      drawing.finishFill(drag)
      if (editing || s.fillFace || drag.sweep) panels()
    }
    showGaps(drag)
    overlay()
  }
  return {
    down,
    move,
    up,
    clear,
    endEdit,
    hover,
    changeMode,
    pickStyle,
    addLayer,
    updateStyle,
    checkArea,
  }
}
