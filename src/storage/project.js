import { History } from './history.js'
import { boards, media } from '../effects/materials.js'
import { frameRecord, itemRecord } from './records.js'
import { cutItem, eraserOutline } from '../scene/erase.js'
import { validText } from '../text/model.js'
import { penPresets } from '../geometry/pen-style.js'
import { defaultSize, validSize } from '../shared/dimensions.js'

const string = (value) => typeof value === 'string'
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const key = (value) => string(value) && value.length > 0
const layerId = (value) => string(value) && /^[\w-]+$/.test(value)
const bool = (value) => typeof value === 'boolean'
const optional = (value, check) => value === undefined || check(value)
function list(value, check) {
  if (!Array.isArray(value)) return false
  for (const entry of value) if (!check(entry)) return false
  return true
}

const paints = (value) => string(value) && (value === 'none' || CSS.supports('color', value))
const optionalPaint = (value) => value == null || value === '' || paints(value)
const coords = (value) => record(value) && Number.isFinite(value.x) && Number.isFinite(value.y)
const finiteFields = (obj, fields) => fields.every((field) => optional(obj[field], Number.isFinite))
const fraction = (v) => Number.isFinite(v) && v >= 0 && v <= 1
const required = (value, check) => check(value)

function validPenStyle(style, check) {
  return (
    check(style.dash, (v) => ['solid', 'dash', 'dot'].includes(v)) &&
    check(style.cap, (v) => ['round', 'butt', 'square'].includes(v)) &&
    check(style.join, (v) => ['round', 'miter', 'bevel'].includes(v)) &&
    check(style.nibAngle, Number.isFinite) &&
    ['sensitivity', 'minimum', 'taperStart', 'taperEnd', 'aspect', 'grain', 'roughness'].every((k) =>
      check(style[k], fraction),
    )
  )
}

function validPen(i) {
  if (!optional(i.opacity, fraction) || !optional(i.texture, fraction)) return false
  if (i.spine === undefined && i.penMode === undefined) return i.penStyle === undefined
  return (
    !i.text &&
    !i.balls &&
    !i.erase &&
    !i.contourFills &&
    key(i.spine) &&
    /^[MLHVCSQTAZmlhvcsqtaz0-9eE +.,\s-]+$/.test(i.spine) &&
    ['free', 'line', 'bezier', 'edited'].includes(i.penMode) &&
    (['edited', 'bezier'].includes(i.penMode) || i.points?.length > 0) &&
    Number.isFinite(i.size) &&
    i.size >= 1 &&
    i.size <= 180 &&
    (i.penStyle === undefined
      ? Object.hasOwn(penPresets, i.tip) && validPenStyle(i, optional)
      : optional(i.tip, (tip) => Object.hasOwn(penPresets, tip)) &&
        record(i.penStyle) &&
        validPenStyle(i.penStyle, required))
  )
}

function validAppearance(i) {
  return (
    validCoat(i) &&
    optional(i.underpaint, (coats) => list(coats, (c) => record(c) && paints(c.fill) && validCoat(c)))
  )
}

function validCoat(i) {
  const g = i.gradient
  return (
    optional(i.coatOpacity, (v) => fraction(v) && v > 0) &&
    optional(i.fade, (v) => Number.isFinite(v) && v >= 0) &&
    optional(i.edgeAlpha, fraction) &&
    optional(i.offset, (v) => Number.isFinite(v) && Math.abs(v) <= 32) &&
    optional(i.touches, (touches) =>
      list(
        touches,
        (t) =>
          record(t) &&
          list(t.points, coords) &&
          t.points.length >= 2 &&
          fraction(t.strength) &&
          optional(t.clip, key) &&
          Number.isFinite(t.width) &&
          t.width > 0,
      ),
    ) &&
    (i.medium === undefined
      ? i.strength === undefined
      : string(i.medium) &&
        Object.hasOwn(media, i.medium) &&
        i.medium !== 'plain' &&
        fraction(i.strength)) &&
    optional(
      g,
      (g) =>
        record(g) &&
        !i.contourFills &&
        !i.erase &&
        /^#[0-9a-f]{6}$/i.test(i.fill) &&
        ['linear', 'radial'].includes(g.type) &&
        Number.isFinite(g.angle) &&
        g.angle >= 0 &&
        g.angle <= 360 &&
        string(g.end) &&
        /^#[0-9a-f]{6}$/i.test(g.end) &&
        optional(g.startAlpha, fraction) &&
        optional(g.endAlpha, fraction) &&
        ([g.x1, g.y1, g.x2, g.y2].every((v) => v === undefined) ||
          ([g.x1, g.y1, g.x2, g.y2].every(Number.isFinite) && (g.x1 !== g.x2 || g.y1 !== g.y2))),
    )
  )
}

function validItem(i) {
  return (
    record(i) &&
    key(i.id) &&
    validPen(i) &&
    string(i.d) &&
    optionalPaint(i.fill) &&
    optionalPaint(i.stroke) &&
    validAppearance(i) &&
    (i.raster === undefined
      ? i.rasterWidth === undefined && i.rasterHeight === undefined
      : !i.gradient &&
        !i.text &&
        !i.balls &&
        !i.points &&
        !i.spine &&
        !i.erase &&
        string(i.raster) &&
        /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(i.raster) &&
        validSize({ width: i.rasterWidth, height: i.rasterHeight })) &&
    finiteFields(i, ['width', 'size', 'smoothing', 'blend', 'roundness']) &&
    optional(i.tip, string) &&
    optional(i.rule, (rule) => rule === 'evenodd' || rule === 'nonzero') &&
    optional(i.blobOutline, bool) &&
    optional(i.erase, bool) &&
    (i.m == null || (list(i.m, Number.isFinite) && i.m.length === 6)) &&
    optional(i.groups, (groups) => list(groups, layerId)) &&
    optional(i.cuts, (cuts) => !i.erase && list(cuts, string)) &&
    optional(
      i.cutEdges,
      (edges) =>
        list(
          edges,
          (edge) =>
            record(edge) && fraction(edge.remaining) && Number.isFinite(edge.fade) && edge.fade >= 0,
        ) && edges.length === i.cuts?.length,
    ) &&
    optional(
      i.points,
      (points) =>
        !i.balls && list(points, (p) => coords(p) && finiteFields(p, ['p', 'tiltX', 'tiltY', 't'])),
    ) &&
    optional(i.balls, (balls) =>
      list(
        balls,
        (b) =>
          coords(b) &&
          Number.isFinite(b.r) &&
          (b.ry == null || Number.isFinite(b.ry)) &&
          optional(b.angle, Number.isFinite) &&
          optional(b.shape, string) &&
          optional(b.subtract, bool),
      ),
    ) &&
    optional(
      i.text,
      (text) =>
        !i.balls &&
        !i.points &&
        !i.erase &&
        record(text) &&
        list(text.ends, Number.isInteger) &&
        validText(i),
    ) &&
    optional(
      i.contourFills,
      (fills) =>
        !i.balls &&
        !i.points &&
        !i.erase &&
        (!i.stroke || i.stroke === 'none') &&
        (!i.rule || i.rule === 'nonzero') &&
        list(fills, paints) &&
        fills.length === i.d.split('M').length - 1,
    ) &&
    optional(
      i.patches,
      (patches) =>
        !i.erase &&
        list(
          patches,
          (p) =>
            record(p) &&
            string(p.d) &&
            paints(p.fill) &&
            validAppearance(p) &&
            (p.stroke === undefined || p.stroke === true),
        ),
    )
  )
}

// Validate the same boundary for file imports and IndexedDB sessions. Resolve
// all revisions and migrate old fields before History reads its current frame.
export function openProject(data) {
  if (
    data?.version !== 1 ||
    !Array.isArray(data.frames) ||
    !Array.isArray(data.items) ||
    !Number.isInteger(data.index) ||
    data.index < 0 ||
    data.index >= data.frames.length
  )
    throw Error('지원하지 않는 프로젝트예요.')

  const items = validateItems(data.items)
  const frames = Array.from(data.frames, (f) => validateFrame(f, items))
  if ([...items.values()].some((i) => i.erase)) migrateErasers(frames, items)
  return new History(null, { frames, items, index: data.index })
}

export function validateItems(entries) {
  const items = new Map()
  for (const entry of entries) {
    if (
      !Array.isArray(entry) ||
      entry.length !== 2 ||
      !key(entry[0]) ||
      items.has(entry[0]) ||
      !validItem(entry[1])
    )
      throw Error('도형 정보를 확인해 주세요.')
    items.set(entry[0], itemRecord(entry[1]))
  }
  return items
}

export function validateFrame(f, items) {
  if (!record(f)) throw Error('프로젝트 정보를 확인해 주세요.')
  // Early v1 projects used the same fixed canvas for every frame.
  const doc = f.width === undefined && f.height === undefined ? { ...f, ...defaultSize } : f
  if (
    !validSize(doc) ||
    !Array.isArray(f.layers) ||
    !f.layers.length ||
    !optional(f.docId, key) ||
    !optional(f.dividers, (paths) =>
      list(paths, (d) => string(d) && /^M[lhvcsqtazLHVCSQTAZ0-9eE +.,\s-]+$/.test(d)),
    ) ||
    !string(f.name) ||
    !optional(
      f.board,
      (b) =>
        record(b) &&
        string(b.kind) &&
        Object.hasOwn(boards, b.kind) &&
        fraction(b.strength) &&
        fraction(b.shadow) &&
        Number.isFinite(b.scale) &&
        b.scale >= 0.5 &&
        b.scale <= 3 &&
        Number.isFinite(b.angle) &&
        b.angle >= 0 &&
        b.angle <= 360,
    ) ||
    !paints(f.bg) ||
    !list(f.palette, paints)
  )
    throw Error('프로젝트 정보를 확인해 주세요.')
  const layers = new Set(),
    ids = new Set()
  for (const l of f.layers) {
    if (
      !record(l) ||
      !layerId(l.id) ||
      layers.has(l.id) ||
      !string(l.name) ||
      !optional(l.role, string) ||
      !optional(l.blend, string) ||
      !optional(l.opacity, Number.isFinite) ||
      !optional(l.visible, bool) ||
      !optional(l.clip, bool) ||
      !optional(l.locked, bool) ||
      !Array.isArray(l.items)
    )
      throw Error('레이어 정보를 확인해 주세요.')
    layers.add(l.id)
    for (const r of l.items) {
      const item = items.get(r)
      if (!item || ids.has(item.id)) throw Error('레이어 정보를 확인해 주세요.')
      ids.add(item.id)
    }
  }
  return frameRecord(doc, (r) => r)
}

// Old projects stored an eraser as an item affecting only earlier siblings.
// Reuse each converted pair of revisions across all undo and redo frames.
function migrateErasers(frames, items) {
  const outlines = new Map(),
    converted = new Map(),
    used = new Set()
  for (const frame of frames) {
    for (const layer of frame.layers) {
      const refs = []
      for (const key of layer.items) {
        const stroke = items.get(key)
        if (!stroke.erase) {
          refs.push(key)
          continue
        }
        if (!outlines.has(key)) {
          outlines.set(key, eraserOutline(stroke))
          converted.set(key, new Map())
        }
        const cache = converted.get(key)
        for (let n = 0; n < refs.length; n++) {
          const ref = refs[n]
          if (!ref) continue
          if (!cache.has(ref)) {
            const item = items.get(ref)
            const result = cutItem(item, outlines.get(key))
            const next = result === item ? ref : result && crypto.randomUUID()
            if (result && next !== ref) items.set(next, itemRecord(result))
            cache.set(ref, next)
          }
          refs[n] = cache.get(ref)
        }
      }
      layer.items = refs.filter(Boolean)
      for (const ref of layer.items) used.add(ref)
    }
  }
  for (const ref of items.keys()) if (!used.has(ref)) items.delete(ref)
}
