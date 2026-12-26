import paper from 'paper'
import { bitmap, drawView, path } from './canvas.js'
import { evaluate } from './object.js'
import { geometry } from './geometry.js'
import { matrix, values } from './model.js'
import { edgeScale, hardEdge, isSoftCut } from '../effects/edges.js'

// Only use pixels to reject misses inside the two bounding boxes (e.g. a
// hollow outline or an existing hole). The stored cut stays a vector path.
let probe
function touches(item, d, box) {
  probe ??= bitmap(1, { width: 256, height: 256 }).getContext('2d', { willReadFrequently: true })
  const scale = Math.min(4, 256 / Math.max(box.width, box.height))
  const w = Math.ceil(box.width * scale),
    h = Math.ceil(box.height * scale)
  if (!w || !h) return false
  probe.clearRect(0, 0, w, h)
  probe.save()
  probe.scale(scale, scale)
  probe.translate(-box.x, -box.y)
  probe.clip(path(d), 'evenodd')
  drawView(probe, { ...evaluate(item), transform: undefined })
  probe.restore()
  const pixels = probe.getImageData(0, 0, w, h).data
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) return true
  return false
}

// Resolve self-crossings once, before clipping with the inverse of the pass.
function eraserOutline(stroke) {
  const outline = new paper.CompoundPath({ pathData: stroke.d, insert: false })
  if (stroke.m) outline.transform(new paper.Matrix(...stroke.m))
  return outline.resolveCrossings()
}

function cutItem(item, outline, edge = hardEdge) {
  if (edge.remaining === 1) return item
  const { x, y, w, h } = geometry(item).inkBounds
  const box = new paper.Rectangle(x, y, w, h)
  const inverse = values(matrix(item).inverse())
  if (!inverse.every(Number.isFinite)) return item
  const transform = new paper.Matrix(...inverse)
  const r = outline.bounds
  const area = new paper.Rectangle(transform.transform(r.topLeft), transform.transform(r.bottomRight))
    .include(transform.transform(r.topRight))
    .include(transform.transform(r.bottomLeft))
  if (!box.intersects(area)) return item
  const cut = outline.clone(false).transform(transform)
  const overlap = box.intersect(cut.bounds)
  if (overlap.isEmpty()) return item
  const d = cut.pathData
  if (geometry(item).hardCuts.includes(d) || !touches(item, d, overlap)) return item
  const cuts = item.cuts ?? []
  const next = { ...item, cuts: [...cuts, d] }
  if (isSoftCut(edge) || item.cutEdges) {
    next.cutEdges = [
      ...(item.cutEdges ?? cuts.map(() => hardEdge)),
      { ...edge, fade: edge.fade / edgeScale(item) },
    ]
  }
  return geometry(next).empty ? null : next
}

export function finishErase(layer, strokes, ids) {
  const cuts = strokes.map(eraserOutline)
  layer.items = layer.items
    .map((item) => {
      if (ids && !ids.has(item.id)) return item
      for (const [index, cut] of cuts.entries()) {
        item = cutItem(item, cut, strokes[index].edge)
        if (!item) break
      }
      return item
    })
    .filter(Boolean)
}
