import { values, local } from '../scene/index.js'
import { clamp, dist } from './coordinates.js'
import { applyNodes, shiftNodes } from '../scene/node-edit.js'
import { guideTargets } from './smart-guides.js'
import { transformDivider } from '../scene/model.js'
import { endpoint, snapPoint } from '../geometry/divider-snap.js'

export function transform(s, drag, p, e) {
  const { t, i, handle: h } = drag
  function apply(transform) {
    if (drag.dividerPaths) {
      if (t === 'move' && !drag.moved && dist(drag.p, p) * s.view.s < 2) return
      drag.moved = true
      const paths = drag.dividerPaths.slice()
      for (const [item] of drag.originals)
        paths[item.index] = transformDivider(drag.dividerPaths[item.index], transform)
      s.currentLayer.dividers = paths
    } else for (const [item, original] of drag.originals) item.m = values(transform.multiply(original))
    if (s.smartGuides !== false && (t === 'move' || t === 'scale')) {
      drag.targets ??= guideTargets(s.doc, drag.originals)
      s.transformGuide = {
        targets: drag.targets,
        pointer: p,
        roomRight: s.view?.right == null ? undefined : s.view.right - e.clientX,
        screenY: e.clientY,
      }
    }
  }
  const dx = p.x - drag.p.x,
    dy = p.y - drag.p.y
  if (t === 'warp') {
    if (!drag.moved && dist(drag.p, p) * s.view.s < 2) return
    drag.moved = true
    const delta = { x: h.origin.x + dx, y: h.origin.y + dy }
    const paths = h.warp.apply(h.index, delta, drag.dividerPaths)
    if (paths) s.currentLayer.dividers = paths
  } else if (t === 'move') {
    const tx = s.snap ? Math.round(dx / 10) * 10 : dx,
      ty = s.snap ? Math.round(dy / 10) * 10 : dy
    apply(new DOMMatrix().translate(tx, ty))
  } else if (t === 'scale' || t === 'rotate') {
    const q = h.base
    const mat = new DOMMatrix().translate(q.x, q.y)
    if (t === 'rotate') {
      let angle =
        ((Math.atan2(p.y - q.y, p.x - q.x) - Math.atan2(drag.p.y - q.y, drag.p.x - q.x)) * 180) / Math.PI
      if (e.shiftKey || s.snap) angle = Math.round(angle / 15) * 15
      mat.rotateSelf(angle)
    } else {
      const k = clamp(dist(p, q) / Math.max(0.1, dist(drag.p, q)), 0.04, 25)
      if (e.shiftKey)
        mat.scaleSelf(
          clamp((p.x - q.x) / (drag.p.x - q.x || 1), 0.04, 25),
          clamp((p.y - q.y) / (drag.p.y - q.y || 1), 0.04, 25),
        )
      else mat.scaleSelf(k)
    }
    apply(mat.translate(-q.x, -q.y))
  } else if (t === 'node' || t === 'tangent') {
    // Keep a click (including slight stylus jitter) selection-only.
    if (!drag.lastNodePoint && dist(p, drag.p) * s.view.s < 2) return
    if (t === 'node' && s.smartGuides !== false) {
      drag.targets ??= guideTargets(s.doc, drag.originals, { edit: s.nodeEdit })
      s.transformGuide = { targets: drag.targets, edit: s.nodeEdit }
    }
    if (t === 'node' && drag.dividerPaths && s.nodeEdit.selected.size === 1) {
      const contour = s.nodeEdit.contours[0]
      if (endpoint(contour, h.n)) {
        drag.anchor ??= { x: h.n.x, y: h.n.y }
        const target = snapPoint(
          s,
          { x: drag.anchor.x + dx, y: drag.anchor.y + dy },
          i.index,
          contour.nodes[0] === h.n ? 0 : -1,
          drag.dividerPaths,
        )
        drag.lastNodePoint = target
        shiftNodes(s.nodeEdit, target.x - h.n.x, target.y - h.n.y)
        return
      }
    }
    const q = local(i, p),
      prev = drag.lastNodePoint ?? local(i, drag.p)
    drag.lastNodePoint = q
    if (t === 'node') shiftNodes(s.nodeEdit, q.x - prev.x, q.y - prev.y)
    else {
      h.n[h.side + 'X'] += q.x - prev.x
      h.n[h.side + 'Y'] += q.y - prev.y
      applyNodes(s.nodeEdit)
    }
  }
}
