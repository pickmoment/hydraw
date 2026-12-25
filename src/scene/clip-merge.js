import paper from 'paper'
import { isSoftCut } from '../effects/edges.js'
import { media } from '../effects/materials.js'
import { detachSource } from './source.js'
import { geometry } from './geometry.js'
import { gradientLine } from './gradient.js'
import { inkTexture } from './pencil.js'

function filledVector(item) {
  return (
    item.d &&
    item.fill &&
    item.fill !== 'none' &&
    !item.raster &&
    !item.contourFills &&
    (!item.stroke || item.stroke === 'none' || !item.width) &&
    !item.fade &&
    !item.offset
  )
}

function opaqueShape(item) {
  return (
    filledVector(item) &&
    /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(item.fill) &&
    !item.texture &&
    !(item.strength && media[item.medium]?.paperGaps) &&
    !item.penStyle?.grain &&
    !item.cutEdges?.some(isSoftCut) &&
    !(
      item.opacity < 1 ||
      item.coatOpacity < 1 ||
      item.gradient?.startAlpha < 1 ||
      item.gradient?.endAlpha < 1
    )
  )
}

export function clipMergeWarning(lower, upper) {
  if (!upper.items.length) return ''
  if (!lower.items.length || !lower.items.every(opaqueShape))
    return '불투명한 면으로 된 밑색이 필요해요.'
  if (!upper.items.every(filledVector))
    return '사진, 외곽선, 흐린 경계가 있는 도형은 밑색에 맞춰 자를 수 없어요.'
  // Cutting a wash would regenerate a new, bleeding edge outside the mask.
  if (
    upper.items.some((i) =>
      [i, ...(i.underpaint ?? [])].some(
        (p) => p.medium === 'wetwash' && p.strength && p.character !== 0,
      ),
    )
  )
    return '수채 번짐이 밑색 밖으로 퍼질 수 있어 클리핑을 유지해요.'
  return ''
}

function outline(item, world = false) {
  const path = new paper.CompoundPath({
    pathData: item.d,
    fillRule: item.rule ?? 'nonzero',
    insert: false,
  })
  for (const child of path.children) child.closed = true
  let shape = path.resolveCrossings().reorient(item.rule !== 'evenodd', true)
  for (const cut of geometry(item).hardCuts) {
    const hole = new paper.CompoundPath({ pathData: cut, fillRule: 'evenodd', insert: false })
    shape = shape.subtract(hole, { insert: false })
  }
  if (world && item.m) shape.transform(new paper.Matrix(...item.m))
  return shape
}

// Pin auto-sized gradients to the original bounds before shortening the path.
function preserveGradient(paint, bounds) {
  const g = paint.gradient
  if (!g && !paint.underpaint) return paint
  const next = { ...paint }
  if (g && g.x1 == null) {
    const [x1, y1, a, b] = gradientLine(bounds, g)
    next.gradient = {
      ...g,
      x1,
      y1,
      x2: g.type === 'radial' ? x1 + a : a,
      y2: g.type === 'radial' ? y1 : b,
    }
  }
  if (paint.underpaint) next.underpaint = paint.underpaint.map((p) => preserveGradient(p, bounds))
  return next
}

// Keep intersections local so transforms and paint coordinates stay intact.
// Compute every path before changing the document.
export function intersectWithBase(lower, upper) {
  if (!upper.items.length) return []
  try {
    let mask
    for (const item of lower.items) {
      const shape = outline(item, true)
      if (shape.isEmpty()) continue
      mask = mask ? mask.unite(shape, { insert: false }) : shape
    }
    if (!mask || mask.isEmpty()) return null
    const result = []
    for (const item of upper.items) {
      const local = mask.clone(false)
      if (item.m) {
        const inverse = new paper.Matrix(...item.m).inverted()
        if (!inverse) return null
        local.transform(inverse)
      }
      const shape = outline(item)
      const clipped = shape.intersect(local, { insert: false })
      if (clipped.isEmpty()) continue
      if (shape.compare(clipped)) {
        result.push(item)
        continue
      }
      const d = clipped.getPathData(null, 9)
      if (!d || /NaN|Infinity/.test(d)) return null
      const { inkBounds, softCuts } = geometry(item)
      const next = { ...preserveGradient(item, inkBounds), d, rule: 'nonzero' }
      if (item.patches) next.patches = item.patches.map((p) => preserveGradient(p, inkBounds))
      if (item.penStyle?.grain) next.texture = item.penStyle.grain
      if (next.texture && inkTexture(item)) next.textureKind = 'ink'
      detachSource(next)
      delete next.cuts
      delete next.cutEdges
      if (softCuts.length) {
        next.cuts = softCuts.map((c) => c.d)
        next.cutEdges = softCuts.map(({ fade, remaining }) => ({ fade, remaining }))
      }
      result.push(next)
    }
    return result
  } catch {
    return null
  }
}
