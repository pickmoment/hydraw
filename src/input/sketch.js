import { rewriteGuides, removeGuides } from '../scene/part-groups.js'
import { editablePath, nodesPath } from '../geometry/curves.js'
import { dividerEraser } from '../geometry/dividers.js'
import { reducePoints, smoothNodes } from '../geometry/common.js'
import { transformDivider, id, refresh } from '../scene/model.js'
import { layerEditable, layerVisible } from '../scene/hierarchy.js'
import { escape as esc } from '../shared/escape.js'
import { dist } from './coordinates.js'
import { ruledLine, rulerActive } from './perspective.js'
import { usingRuler, rulerGeometry, startRuler, adjustRuler } from './sketch-ruler.js'
import { rulerOverlay } from './ruler-overlay.js'
import { guideTargets, nodeOverlay } from './smart-guides.js'
import { dividerSection } from '../geometry/divider-section.js'
import { studioBoundary } from '../watercolor/guides.js'
import { connectedDividers, endpoint, snapPoint, nearestDivider } from '../geometry/divider-snap.js'
import { heldShape } from '../geometry/sketch-edit.js'
import { createSketchTools, sketchToolsGuide } from './sketch-tools.js'

export const dividerRadius = 9

// Keep the draggable anchors in sync when a path operation replaces the line.
function editDivider(layer, index, anchor) {
  const contour = editablePath(layer.dividers[index])[0]
  return {
    layer,
    index,
    anchor: anchor ?? contour.nodes[0],
    contour,
    get d() {
      return layer.dividers[index]
    },
    set d(value) {
      layer.dividers = layer.dividers.with(index, value)
      this.contour = editablePath(value)[0]
    },
  }
}

// Guides share the document's coordinate system. Only the overlay draws
// their dash and handles; the fill solver reads the centre paths directly.
export function sketchGuide(s, px) {
  let html = usingRuler(s) ? rulerOverlay(s, px) : ''
  const divider = (d, selected = false) =>
    `<path data-divider="" ${selected ? 'data-selected="true"' : ''} d="${esc(d)}" fill="none" stroke="${selected ? '#3847e5' : '#089bd9'}" stroke-opacity=".9" stroke-width="${px * (selected ? 2.6 : 1.8)}" stroke-dasharray="${px * 6} ${px * 4}" stroke-linecap="round"/>`

  const selected = new Set(s.dividerSelection.map((item) => item.index))
  for (const layer of s.doc.layers) {
    if (!s.showDividers || !layerVisible(layer) || !layer.dividers?.length) continue
    const current = layer === s.currentLayer
    const hit = s.traceHit?.layer === layer ? s.traceHit : null
    html += `<g opacity="${layer.opacity * (s.tool === 'wash' ? s.wash.guideOpacity : 1)}">`
    for (const [j, d] of layer.dividers.entries()) {
      if (current && s.dividerDraft && s.dividerEdit?.index === j) continue
      const pieces = current && s.dividerCuts?.get(j)
      if (pieces) for (const piece of pieces) html += divider(piece)
      else
        html += divider(
          d,
          (current &&
            (selected.has(j) || s.dividerEdit?.index === j || s.sketchTask?.indices?.has(j))) ||
            (!hit?.section && (hit?.connected?.has(j) ?? hit?.index === j)),
        )
    }
    html += '</g>'
  }
  if (s.tool === 'wash' && s.showDividers && s.wash.guide === 'area') {
    const { joins } = studioBoundary(s.doc.layers, s.wash.guideGap, s.doc)
    if (joins.length)
      html += `<path data-studio-joins="" d="${joins.join('')}" fill="none" stroke="#ea7918" stroke-width="${2.5 * px}" stroke-linecap="round" opacity="${s.wash.guideOpacity}"/>`
  }
  if (s.traceHit?.section)
    html += `<path data-divider-section="" d="${esc(s.traceHit.section.d)}" fill="none" stroke="${s.eraseDivider || s.quickErase ? '#e44e36' : '#3847e5'}" stroke-width="${3.6 * px}" stroke-linecap="round"/>`
  if (s.dividerTip)
    html += `<circle cx="${s.dividerTip.x}" cy="${s.dividerTip.y}" r="${dividerRadius * px}" stroke="#3847e5" stroke-width="${px}" fill="#3847e51a"/>`
  if (s.dividerDraft) {
    if (s.smartGuides !== false && s.sketchAlignment) {
      const { point, targets } = s.sketchAlignment
      html += nodeOverlay([point], targets, px, 18)
    }
    html += s.shapePreview
      ? `<path data-held-shape="" d="${esc(s.dividerDraft)}" fill="none" stroke="#109268" stroke-width="${px * 2.5}"/>`
      : divider(s.dividerDraft)
  }
  if (s.dividerEdit)
    for (const n of s.dividerEdit.contour.nodes)
      html += `<circle data-sketch-node="" cx="${n.x}" cy="${n.y}" r="${px * 5}" fill="white" stroke="#3356cc" stroke-width="${px * 1.6}"/>`

  return html + sketchToolsGuide(s, px)
}
export function createSketch(
  s,
  { drawing, curve, overlay, commit, activeLayer, notify, ensureSketchVisible, panels, open, close },
) {
  const tools = createSketchTools(s, {
    commit,
    panels,
    overlay,
    notify,
    open,
    close,
    clear,
    editDivider,
  })
  let shapeTimer
  function resetShape() {
    clearTimeout(shapeTimer)
    s.shapePreview = null
  }
  function waitForShape(drag, p, points) {
    resetShape()
    if (!s.holdShape || points.length < 2) return
    shapeTimer = setTimeout(() => {
      const d = heldShape(points, s.view.s)
      if (!d || !s.sketching || !s.dividerDraft) return
      s.shapePreview = { drag, p }
      s.dividerDraft = d
      s.sketchAlignment = s.dividerSnapPoint = null
      overlay()
    }, 500)
  }
  function trace(paths) {
    if (!s.showDividers || !paths.length) {
      notify(
        s.showDividers
          ? '참조 범위 안에서 따라 그릴 밑그림 선을 눌러 주세요.'
          : '눈 버튼으로 밑그림 선을 표시하세요.',
      )
      return
    }
    const layer = activeLayer()
    if (!layer || !layerEditable(layer, s.pin)) {
      notify('그릴 레이어를 표시하고 잠금을 해제하세요.')
      return
    }
    const strokes = paths.map((spine) => {
      const item = { ...s.pen, id: id(), penMode: 'edited', spine, fill: s.color }
      refresh(item)
      return item
    })
    for (const item of strokes) layer.items.push(item)
    commit()
    notify(
      `${layer.name} 레이어에 ${strokes.length}획을 그렸어요. 눈 버튼으로 밑그림 선을 숨길 수 있어요.`,
    )
  }
  function hit(p, tolerance = 9) {
    const layer = s.currentLayer
    if (!s.showDividers || !layerEditable(layer) || !layer.dividers) return -1
    return nearestDivider(layer.dividers, p, tolerance / s.view.s)?.index ?? -1
  }
  function traceAt(p, tolerance = 9) {
    const erase = s.sketching && (s.eraseDivider || s.quickErase)
    if (!s.showDividers || (erase && !layerEditable(s.currentLayer))) return null
    let found = null
    let radius = tolerance / s.view.s
    const studio = s.tool === 'wash'
    for (const layer of erase
      ? [s.currentLayer]
      : studio
        ? s.doc.layers.filter(layerVisible)
        : s.traceLayers) {
      if (!layer.dividers?.length) continue
      const match = nearestDivider(layer.dividers, p, radius)
      if (match) {
        radius = match.distance
        found = { layer, index: match.index }
      }
    }
    if (studio) return found
    if (found && (erase || s.traceStyle === 'section')) {
      found.section = dividerSection(found.layer.dividers, found.index, p, 2 / s.view.s, {
        allowWhole: !erase || s.eraseUnsplit,
      })
      if (!found.section) return null
    } else if (found && s.traceStyle === 'connected') {
      found.connected = connectedDividers(found.layer.dividers, found.index)
    }
    return found
  }
  function clear() {
    resetShape()
    s.sketchTask = null
    s.quickErase = false
    s.traceHit = null
    s.sketchAlignment = null
    s.rulerPoint = s.rulerPreview = s.rulerTargets = null
    s.dividerSnapPoint = s.dividerEdit = s.dividerDraft = s.dividerCuts = s.dividerTip = null
  }
  function hold(value, point) {
    if (value) {
      if (
        !s.sketching ||
        s.curve ||
        s.eraseDivider ||
        s.sketchTask ||
        !s.showDividers ||
        s.hand ||
        s.picking
      )
        return
      const editing = !!s.dividerEdit
      clear()
      if (editing) panels()
    } else if (!s.quickErase) return
    s.quickErase = value
    s.traceHit = value && point ? traceAt(point) : null
    overlay()
  }
  function eraseHit(hit) {
    const layer = s.currentLayer
    if (!hit?.section || hit.layer !== layer || !layerEditable(layer)) return
    s.traceHit = null
    rewriteGuides(layer, new Map([[hit.index, hit.section.rest]]))
    commit()
  }
  // Index the fixed geometry once. Use the displayed tip after any endpoint
  // snap, angle constraint or ruler projection, never the raw pointer.
  function align(drag, point) {
    if (s.smartGuides === false || dist(drag.rawStart, point) * s.view.s < 2) {
      s.sketchAlignment = null
      return
    }
    if (!drag.targets) {
      const points = drag.node
        ? s.dividerEdit.contour.nodes.filter((n) => n !== drag.node)
        : [drag.edgeStart ?? drag.p]
      const exclude = drag.node ? { layer: s.currentLayer, index: s.dividerEdit.index } : null
      drag.targets = guideTargets(s.doc, [], { dividers: 'nodes', points, exclude })
    }
    s.sketchAlignment = { point, targets: drag.targets }
  }
  function addPaths(...paths) {
    const layer = s.currentLayer
    const copies = drawing.matrices().flatMap((m) => paths.map((d) => transformDivider(d, m)))
    layer.dividers = [...(layer.dividers ?? []), ...copies]
  }
  function stampRuler() {
    if (!usingRuler(s)) return
    if (!layerEditable(s.currentLayer)) return notify('현재 레이어를 표시하고 잠금을 해제하세요.')
    ensureSketchVisible()
    const { edges } = rulerGeometry(s.ruler)
    if (s.ruler.kind === 'straight') addPaths(edges[0])
    else addPaths(...edges)
    commit()
  }
  function onSection(drag, p) {
    const source = drag.source
    if (!source?.section) return false
    const hit = traceAt(p, drag.tolerance)
    return (
      hit?.layer === source.layer && hit.index === source.index && hit.section?.d === source.section.d
    )
  }
  function previewSection(drag, p) {
    const hit = onSection(drag, p) ? drag.source : null
    if (s.traceHit !== hit) {
      s.traceHit = hit
      overlay()
    }
  }
  function down(base) {
    if (!layerEditable(s.currentLayer)) {
      notify('현재 레이어를 표시하고 잠금을 해제하세요.')
      return
    }
    ensureSketchVisible()
    const drag = { ...base, rawStart: base.p, t: 'sketch', erase: s.eraseDivider || s.quickErase }
    if (s.sketchTask) return tools.down(drag)
    if (usingRuler(s) && !drag.erase) {
      clear()
      return startRuler(s, drag)
    }
    if (s.sectionEraser) {
      s.traceHit = traceAt(base.p, base.tolerance)
      overlay()
      return { ...drag, section: true, source: s.traceHit, temporary: s.quickErase }
    }
    if (drag.erase) {
      s.dividerTip = base.p
      overlay()
      return drag
    }
    const near = (p) => dist(base.p, p) * s.view.s < 10
    const node = s.dividerEdit?.contour.nodes.find(near)
    if (node) return { ...drag, node, original: { ...node } }
    const wasEditing = !!s.dividerEdit
    clear()
    if (wasEditing) panels()
    drag.p = snapPoint(s, base.p)
    if (s.dividerMode === 'bezier') return curve.down({ ...base, p: drag.p, rawStart: base.p })
    drag.points = [drag.p]

    overlay()
    return drag
  }
  function move(drag, p, shift) {
    if (drag.task) return tools.move(drag, p)
    if (drag.temporary && !s.quickErase) return
    if (drag.ruler) {
      if (drag.project) {
        s.rulerPoint = drag.project(p)
        s.dividerDraft = drag.project.spine()
        align(drag, s.rulerPoint)
      } else {
        s.rulerPreview = adjustRuler(drag, p, shift, s.doc)
        s.rulerTargets = drag.targets
      }
      overlay()
      return
    }
    if (drag.section) return previewSection(drag, p)
    if (!drag.erase) {
      if (drag.node) {
        const n = drag.original
        const { contour, index } = s.dividerEdit
        if (endpoint(contour, drag.node)) {
          const q = snapPoint(
            s,
            { x: n.x + p.x - drag.p.x, y: n.y + p.y - drag.p.y },
            index,
            contour.nodes[0] === drag.node ? 0 : -1,
          )
          p = { x: drag.p.x + q.x - n.x, y: drag.p.y + q.y - n.y }
        }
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
        align(drag, drag.node)
      } else if (s.dividerMode === 'line' || s.dividerMode === 'ruler') {
        const q = ruledLine(s, drag.p, p, shift)
        const ruled = rulerActive(s)
        const end = ruled ? q : snapPoint(s, q)
        if (ruled) s.dividerSnapPoint = null
        drag.end = end
        align(drag, end)
        s.dividerDraft = nodesPath([{ nodes: [drag.p, end] }])
      } else {
        if (s.shapePreview?.drag === drag && dist(p, s.shapePreview.p) * s.view.s < 4) return
        if (drag.points.length > 1 && dist(p, drag.points.at(-1)) * s.view.s < 1) return
        if (dist(p, drag.points.at(-1)) * s.view.s >= 1) drag.points.push(p)
        const end = snapPoint(s, p)
        const points =
          s.dividerSnapPoint && drag.points.length > 1 ? drag.points.with(-1, end) : drag.points
        const closed = points.length > 4 && dist(drag.p, end) * s.view.s < 8
        const simple = reducePoints(points, 1 / s.view.s)
        if (closed && simple.length > 3) simple.pop()
        s.dividerDraft = nodesPath([{ nodes: smoothNodes(simple, 0.8, closed), closed }])
        waitForShape(drag, p, points)
        align(drag, closed ? drag.p : points.at(-1))
      }
    } else {
      const start = drag.last ?? drag.p
      if (dist(start, p) * s.view.s < (drag.last ? 0.1 : 3)) return
      drag.cut ??= dividerEraser(s.currentLayer.dividers ?? [], dividerRadius / s.view.s)
      s.dividerCuts = drag.cut(start, p)
      s.dividerTip = p
      drag.last = p
    }
    overlay()
  }
  function up(drag, p, shift) {
    if (drag.task) return tools.up(drag, p)
    if (drag.temporary && !s.quickErase) return
    move(drag, p, shift)
    const held = s.shapePreview?.drag === drag
    resetShape()
    s.sketchAlignment = null
    if (drag.ruler) {
      const moved = dist(drag.p, p) * s.view.s >= 2
      const d = s.dividerDraft
      if (moved && s.rulerPreview) s.ruler = s.rulerPreview
      clear()
      if (drag.project && drag.project.span() * s.view.s >= 2) {
        addPaths(d)
        commit()
      } else overlay()
      if (moved && drag.handle && drag.handle !== 'move') panels()
      return
    }
    const layer = s.currentLayer
    const paths = layer.dividers ?? []
    const tap = dist(drag.rawStart, p) * s.view.s < 3
    const end = drag.end ?? s.dividerSnapPoint ?? p
    s.dividerSnapPoint = null
    if (drag.section) {
      const hit = s.traceHit
      s.traceHit = null
      if (!hit || hit.layer !== layer || !layerEditable(layer)) {
        if (!drag.source)
          notify(
            s.eraseUnsplit
              ? '현재 레이어에서 교차점을 피해 점선을 눌러 주세요.'
              : '현재 레이어에서 교차점으로 나뉜 구간의 안쪽을 눌러 주세요.',
          )
        overlay()
        return
      }
      eraseHit(hit)
      return
    }
    if (!drag.erase) {
      if (drag.node) {
        if (tap) s.dividerEdit.contour = editablePath(paths[s.dividerEdit.index])[0]
        else s.dividerEdit.d = s.dividerDraft
      } else if (
        (tap && !held && (drag.points?.length ?? 0) < 5) ||
        (drag.end && dist(drag.p, end) * s.view.s < 0.5)
      ) {
        const index = hit(p, drag.tolerance)
        if (index >= 0) s.dividerEdit = editDivider(layer, index, p)
      } else {
        addPaths(s.dividerDraft)
      }
      s.dividerDraft = null
    } else {
      if (s.dividerCuts) {
        if (s.dividerCuts.size) rewriteGuides(layer, s.dividerCuts)
      } else {
        const index = hit(drag.p)
        if (index >= 0) removeGuides(layer, [index])
      }
      clear()
    }
    if (layer.dividers === paths) overlay()
    else commit()
    if (s.dividerEdit || (!paths.length && layer.dividers?.length)) panels()
  }
  return {
    down,
    move,
    up,
    clear,
    stampRuler,
    hit,
    trace,
    traceAt,
    onSection,
    previewSection,
    hold,
    eraseHit,
    action: tools.action,
  }
}
