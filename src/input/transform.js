import { values, local, refresh } from '../scene/index.js'
import { clamp, dist } from './coordinates.js'

export function transform(s, drag, p, e, guides) {
  const { t, i, m, handle: h } = drag
  const dx = p.x - drag.p.x,
    dy = p.y - drag.p.y
  if (t === 'move') {
    const tx = s.snap ? Math.round(dx / 10) * 10 : dx,
      ty = s.snap ? Math.round(dy / 10) * 10 : dy
    i.m = values(new DOMMatrix().translate(tx, ty).multiply(m))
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
    i.m = values(mat.translate(-q.x, -q.y).multiply(m))
  } else if (t === 'ball' || t === 'radius' || t === 'height') {
    const b = i.balls[h.j],
      q = local(i, p)
    if (t === 'ball') {
      b.x = q.x
      b.y = q.y
    } else if (t === 'height') b.ry = clamp(Math.abs(q.y - b.y), 2, 1000)
    else b.r = clamp(dist(q, b), 2, 1000)
    refresh(i)
  } else if (t === 'node' || t === 'tangent') {
    const n = h.n,
      q = local(i, p)
    if (t === 'node') {
      for (const side of ['in', 'out']) {
        n[side + 'X'] += q.x - n.x
        n[side + 'Y'] += q.y - n.y
      }
      n.x = q.x
      n.y = q.y
    } else {
      n[h.side + 'X'] = q.x
      n[h.side + 'Y'] = q.y
    }
    // Node editing bakes the metaballs into a path, which remains a fill boundary.
    if (i.balls) i.blobOutline = true
    delete i.balls
    delete i.points
    guides.applyNodes(i)
  }
}
