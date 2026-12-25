import paper from 'paper'
import { isSoftCut } from '../effects/edges.js'

const none = Object.freeze([])
const zero = Object.freeze({ x: 0, y: 0, w: 0, h: 0 })

export function transformedBounds({ x, y, w, h }, a, b, c, d, e, f) {
  return {
    x: a * x + c * y + e + Math.min(0, a * w) + Math.min(0, c * h),
    y: b * x + d * y + f + Math.min(0, b * w) + Math.min(0, d * h),
    w: Math.abs(a * w) + Math.abs(c * h),
    h: Math.abs(b * w) + Math.abs(d * h),
  }
}

function path(d, fillRule) {
  if (!paper.project) paper.setup([1, 1])
  return new paper.CompoundPath({ pathData: d, fillRule, insert: false })
}

function box({ x, y, width, height }, stroke = 0) {
  return Object.freeze({ x: x - stroke / 2, y: y - stroke / 2, w: width + stroke, h: height + stroke })
}

// Each mask has its own parity. Paper unions the array of operands
// before subtraction, so overlapping passes cannot restore paint.
function subtract(base, cuts) {
  const masks = cuts.map((cut) => path(cut, 'evenodd'))
  return base.subtract(masks, { insert: false })
}

// Paper traces the filled faces with clockwise shells and counterclockwise
// holes. Each hole belongs to the smallest enclosing shell. An island inside
// a hole is a separate shell, even if it covers the hole's interior point.
function components(outline) {
  const contours = outline.children ?? [outline]
  const shells = contours
    .filter((c) => c.clockwise)
    .map((shell) => ({ shell, bounds: shell.bounds, d: shell.getPathData(null, 9) }))
  for (const hole of contours) {
    if (hole.clockwise) continue
    const bounds = hole.bounds
    let owner
    for (const part of shells) {
      const { shell } = part
      if (!part.bounds.contains(bounds)) continue
      if (owner && owner.shell.area <= shell.area) continue
      if (shell.contains(hole.firstSegment.point)) owner = part
    }
    if (!owner) return null
    owner.d += hole.getPathData(null, 9)
  }
  return Object.freeze(shells.map(({ d }) => Object.freeze({ d, rule: 'nonzero' })))
}

// Keep only plain data in the cache. Drawing reads the source and masks
// directly, so a canvas repaint never has to construct a Paper path.
function snapshot(d, rule, paths, stroke, textWidth, textHeight, edges) {
  paths = paths.length ? Object.freeze(paths.slice()) : none
  const cutEdges = edges.length ? Object.freeze(edges.map((e) => Object.freeze({ ...e }))) : none
  // A partial fade is an opacity mask, not a solid hole. Keep it separate
  // when computing vector bounds and baking the remaining hard cuts.
  const softCuts = []
  const cuts = paths.filter((d, index) => {
    const edge = cutEdges[index]
    if (!isSoftCut(edge)) return true
    softCuts.push(Object.freeze({ d, ...edge, rule: 'evenodd' }))
    return false
  })
  const textBox =
    !cuts.length && textWidth != null && Object.freeze({ x: 0, y: 0, w: textWidth, h: textHeight })
  let inkBounds, parts, empty

  function measure(bake) {
    if (inkBounds && (!bake || parts !== undefined)) return
    if (!d) {
      inkBounds = zero
      empty = true
      parts = none
      return
    }
    try {
      const base = path(d, rule)
      inkBounds ??= box(base.bounds, stroke)
      // A stroked centerline cannot be subtracted like a fill. Only mark it
      // erased if the masks cover even the frame around its round caps.
      if (stroke) {
        if (!bake) return
        parts = null
        empty = base.isEmpty()
        if (!empty && cuts.length) {
          const frame = new paper.Path.Rectangle({
            rectangle: base.bounds.expand(stroke),
            insert: false,
          })
          empty = subtract(frame, cuts).isEmpty()
        }
        return
      }
      if (!bake && !cuts.length) return
      const visible = cuts.length ? subtract(base, cuts) : base.resolveCrossings()
      parts = visible.isEmpty() ? none : components(visible)
      empty = parts?.length === 0
      if (parts && cuts.length) inkBounds = empty ? zero : box(visible.bounds)
    } catch {
      // Never interpret a failed boolean as a fully erased object.
      parts = null
      inkBounds ??= zero
      empty = false
    }
  }

  const shape = Object.freeze({
    d,
    rule,
    cuts: paths,
    cutEdges,
    hardCuts: Object.freeze(cuts),
    softCuts: Object.freeze(softCuts),
    get bounds() {
      return textBox || this.inkBounds
    },
    get inkBounds() {
      measure(false)
      return inkBounds
    },
    get empty() {
      measure(true)
      return empty
    },
  })
  return {
    shape,
    stroke,
    textWidth,
    textHeight,
    materialize() {
      if (stroke) return null
      measure(true)
      return parts
    },
  }
}

// Match by local geometry, including in-place edits to a cuts array. Keep
// recent snapshots available to transformed copies and history revisions.
const cache = new WeakMap()
const recent = new Map()
function lookup(item) {
  const d = item.d || ''
  const rule = item.rule === 'evenodd' ? 'evenodd' : 'nonzero'
  const cuts = item.cuts || none
  const edges = item.cutEdges || none
  const stroke = item.stroke && item.stroke !== 'none' && item.width > 0 ? +item.width : 0
  const { width, height } = item.text ?? {}
  function matches(entry) {
    return (
      entry &&
      entry.shape.d === d &&
      entry.shape.rule === rule &&
      entry.stroke === stroke &&
      entry.textWidth === width &&
      entry.textHeight === height &&
      entry.shape.cuts.length === cuts.length &&
      entry.shape.cutEdges.length === edges.length &&
      edges.every(
        (e, i) =>
          entry.shape.cutEdges[i].fade === e.fade && entry.shape.cutEdges[i].remaining === e.remaining,
      ) &&
      cuts.every((cut, i) => entry.shape.cuts[i] === cut)
    )
  }
  const previous = cache.get(item)
  if (matches(previous)) return previous
  let entry = recent.get(d)
  if (!matches(entry)) {
    entry = snapshot(d, rule, cuts, stroke, width, height, edges)
    recent.set(d, entry)
    if (recent.size > 64) recent.delete(recent.keys().next().value)
  }
  cache.set(item, entry)
  return entry
}

export function geometry(item) {
  return lookup(item).shape
}

// [] is an empty fill. null means the source and masks must be retained.
export function materialize(item) {
  return lookup(item).materialize()
}
