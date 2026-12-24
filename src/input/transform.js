import { values, local, refresh } from '../scene/index.js'
import { clamp, dist } from './coordinates.js'
import { applyNodes, shiftNodes } from '../scene/node-edit.js'
import { ballAxes } from './balls.js'
import { guideTargets } from './smart-guides.js'
import { transformDivider } from '../scene/model.js'

export function transform(s, drag, p, e) {
  const { t, i, handle: h } = drag
  function apply(transform) {
    if (drag.dividerPath) {
      if (t === 'move' && !drag.moved && dist(drag.p, p) * s.view.s < 2) return
      drag.moved = true
      i.d = transformDivider(drag.dividerPath, transform)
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
  if (t === 'move') {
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
  } else if (t === 'ball' || t === 'radius' || t === 'height') {
    const b = i.balls[h.j],
      q = local(i, p)
    if (t === 'ball') {
      const start = local(i, drag.p)
      b.x = drag.ballOrigin.x + q.x - start.x
      b.y = drag.ballOrigin.y + q.y - start.y
    } else if (t === 'height') {
      const v = ballAxes(b).vertical
      b.ry = clamp(Math.abs((q.x - b.x) * v.x + (q.y - b.y) * v.y), 2, 1000)
    } else b.r = clamp(dist(q, b), 2, 1000)
    refresh(i)
  } else if (t === 'node' || t === 'tangent') {
    // Keep a click (including slight stylus jitter) selection-only.
    if (!drag.lastNodePoint && dist(p, drag.p) * s.view.s < 2) return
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
