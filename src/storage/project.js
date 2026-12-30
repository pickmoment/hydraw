import { validParts } from '../scene/part-groups.js'
import { History, checkpoint, expand, packDividers, projectVersion } from './history.js'
import { boards, media, looks } from '../effects/materials.js'
import { frameRecord, itemRecord } from './records.js'
import { expandRevision, packRevision } from './revisions.js'
import { validText } from '../text/model.js'
import { validPenSettings } from '../geometry/pen-style.js'
import { validSize } from '../shared/dimensions.js'

const string = (value) => typeof value === 'string'
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const key = (value) => string(value) && value.length > 0
const layerId = (value) => string(value) && /^[\w-]+$/.test(value)
const bool = (value) => typeof value === 'boolean'
const validDividers = (paths) =>
  list(paths, (d) => string(d) && /^M[lhvcsqtazLHVCSQTAZ0-9eE +.,\s-]+$/.test(d))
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
const validLook = (value) =>
  optional(value.look, (k) => string(k) && Object.hasOwn(looks, k)) &&
  optional(value.lookStrength, fraction)

function validSource(i) {
  if (!optional(i.opacity, fraction) || !optional(i.texture, fraction)) return false
  if (i.textureKind !== undefined && (i.textureKind !== 'ink' || !i.texture || i.spine)) return false
  if (i.spine === undefined)
    return (
      i.penMode === undefined &&
      i.penStyle === undefined &&
      i.points === undefined &&
      i.tip === undefined &&
      i.size === undefined &&
      i.smoothing === undefined
    )
  return (
    !i.text &&
    !i.contourFills &&
    !i.raster &&
    key(i.spine) &&
    /^[MLHVCSQTAZmlhvcsqtaz0-9eE +.,\s-]+$/.test(i.spine) &&
    ['free', 'line', 'bezier', 'edited'].includes(i.penMode) &&
    (['edited', 'bezier'].includes(i.penMode) || i.points?.length > 0) &&
    validPenSettings(i)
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
    validLook(i) &&
    optional(i.character, fraction) &&
    optional(i.grainScale, (v) => Number.isFinite(v) && v >= 0.25 && v <= 4) &&
    optional(i.grainAngle, (v) => Number.isFinite(v) && v >= 0 && v <= 360) &&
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
    i.erase === undefined &&
    validSource(i) &&
    optional(i.bucket, bool) &&
    (i.wash === undefined || (i.wash === true && !!i.raster)) &&
    (i.relief === undefined ||
      (i.wash && string(i.relief) && /^data:image\/png;base64,[a-z0-9+/]+=*$/i.test(i.relief))) &&
    (i.light === undefined || (i.wash && Number.isFinite(i.light) && i.light >= 0 && i.light <= 360)) &&
    string(i.d) &&
    optionalPaint(i.fill) &&
    optionalPaint(i.stroke) &&
    validAppearance(i) &&
    (i.raster === undefined
      ? i.rasterWidth === undefined && i.rasterHeight === undefined && i.workOnly === undefined
      : !i.gradient &&
        !i.text &&
        optional(i.workOnly, bool) &&
        string(i.raster) &&
        /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(i.raster) &&
        validSize({ width: i.rasterWidth, height: i.rasterHeight })) &&
    optional(i.width, Number.isFinite) &&
    optional(i.rule, (rule) => rule === 'evenodd' || rule === 'nonzero') &&
    (i.m == null || (list(i.m, Number.isFinite) && i.m.length === 6)) &&
    optional(i.groups, (groups) => list(groups, layerId)) &&
    optional(i.cuts, (cuts) => list(cuts, string)) &&
    optional(
      i.cutEdges,
      (edges) =>
        list(
          edges,
          (edge) =>
            record(edge) && fraction(edge.remaining) && Number.isFinite(edge.fade) && edge.fade >= 0,
        ) && edges.length === i.cuts?.length,
    ) &&
    optional(i.points, (points) =>
      list(points, (p) => coords(p) && finiteFields(p, ['p', 'tiltX', 'tiltY', 't'])),
    ) &&
    optional(i.text, (text) => record(text) && list(text.ends, Number.isInteger) && validText(i)) &&
    optional(
      i.contourFills,
      (fills) =>
        (!i.stroke || i.stroke === 'none') &&
        (!i.rule || i.rule === 'nonzero') &&
        list(fills, paints) &&
        fills.length === i.d.split('M').length - 1,
    ) &&
    optional(i.patches, (patches) =>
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

export function openProject(data) {
  if (data?.version !== projectVersion) throw Error('지원하지 않는 프로젝트예요.')
  return restoreHistory(data.records, data.index)
}

// Files and IndexedDB use the same record format. Validate each revision
// before use, including steps beyond the undo cursor.
export function restoreHistory(records, index, docId = records?.[0]?.frame?.docId) {
  if (
    !Array.isArray(records) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= records.length ||
    !key(docId) ||
    !docId.isWellFormed()
  )
    throw Error('지원하지 않는 프로젝트예요.')
  const history = new History()
  const active = new Map()
  let previous
  for (const [step, entry] of records.entries()) {
    if (!Array.isArray(entry?.items) || entry.frame?.docId !== docId)
      throw Error('저장된 편집 기록이 올바르지 않아요.')
    const items = Array.from(entry.items, (pair) => {
      if (
        !Array.isArray(pair) ||
        !key(pair[0]) ||
        history.items.has(pair[0]) ||
        (pair.length === 3 && active.get(pair[1]?.id) !== pair[2])
      )
        throw Error('도형 정보를 확인해 주세요.')
      const expanded = expandRevision(pair, history.items)
      if (!validItem(expanded)) throw Error('도형 정보를 확인해 주세요.')
      const baseRef = active.get(expanded.id)
      const base = history.items.get(baseRef)
      const item = itemRecord(expanded, base)
      history.items.set(pair[0], item)
      return packRevision(pair[0], item, baseRef, base, pair.length === 3 ? pair[1] : undefined)
    })
    const frame = validateFrame(entry.frame, step, previous, history.items, active)
    if (items.some(([ref, item]) => active.get(item.id) !== ref))
      throw Error('도형 정보를 확인해 주세요.')
    const revision = { frame, items }
    if (entry.layerChange !== undefined) {
      const pair = entry.layerChange
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !previous?.layers.some((l) => l.id === pair[0]) ||
        !frame.layers.some((l) => l.id === pair[1])
      )
        throw Error('레이어 변경 기록을 확인해 주세요.')
      revision.layerChange = pair.slice()
    }
    history.records.push(revision)
    previous = expand(frame, previous)
  }
  history.seek(index, index === records.length - 1 ? previous : undefined)
  return history
}

function validPatch(patch, prior) {
  return (
    prior &&
    Array.isArray(patch) &&
    (patch.length === 2 || patch.length === 4) &&
    list(patch, (n) => Number.isInteger(n) && n >= 0) &&
    patch[0] + patch[1] <= prior.items.length &&
    (patch.length === 2 || patch[2] + patch[3] <= prior.dividers?.length)
  )
}

function validateFrame(f, step, previous, items, active) {
  if (
    !validSize(f) ||
    !validLook(f) ||
    !Array.isArray(f.layers) ||
    !f.layers.length ||
    !optional(f.sketchId, key) ||
    !optional(f.dividers, validDividers) ||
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
  const layers = new Set()
  for (const [index, l] of f.layers.entries()) {
    if (
      !record(l) ||
      !layerId(l.id) ||
      layers.has(l.id) ||
      !string(l.name) ||
      !string(l.role) ||
      !string(l.blend) ||
      !fraction(l.opacity) ||
      !bool(l.visible) ||
      !optional(l.clip, bool) ||
      !bool(l.locked) ||
      !optional(l.dividers, validDividers) ||
      !Array.isArray(l.items)
    )
      throw Error('레이어 정보를 확인해 주세요.')
    layers.add(l.id)
    const prior = previous?.layers[index]
    if (
      l.patch !== undefined &&
      (checkpoint(step) ||
        prior?.id !== l.id ||
        !validPatch(l.patch, prior) ||
        (l.patch.length === 4 && f.dividers))
    )
      throw Error('저장된 편집 기록이 올바르지 않아요.')
    if (l.parts !== undefined) {
      // Indices refer to the expanded layer, including the untouched prefix and suffix.
      const retained = l.patch?.length === 4 ? prior.dividers.length - l.patch[3] : 0
      if (!validParts(l.parts, retained + (l.dividers?.length ?? 0)))
        throw Error('부품의 밑그림 선 정보를 확인해 주세요.')
    }
  }

  // Remove all replaced ranges before checking insertions so items can
  // move between layers without scanning unchanged prefixes and suffixes.
  if (previous) {
    for (const [index, layer] of previous.layers.entries()) {
      const [start, count] = f.layers[index]?.patch ?? [0, layer.items.length]
      for (let i = start; i < start + count; i++) active.delete(items.get(layer.items[i]).id)
    }
  }
  const frame = frameRecord(f, (ref) => {
    const item = items.get(ref)
    if (!item || active.has(item.id)) throw Error('레이어 정보를 확인해 주세요.')
    active.set(item.id, ref)
    return ref
  })
  // Older v2 frames stored all guides at document level.
  if (f.dividers?.length) {
    const base = frame.layers.find((layer) => layer.role === 'base') ?? frame.layers[0]
    base.dividers = [...(base.dividers ?? []), ...f.dividers]
  }
  for (const [index, layer] of f.layers.entries()) {
    const target = frame.layers[index]
    if (layer.patch) target.patch = layer.patch.slice()
    const prior = previous?.layers[index]
    // Compact legacy snapshots on import, including document-level guides.
    if (target.patch?.length !== 4 && !checkpoint(step) && prior?.id === layer.id)
      packDividers(target, prior)
  }
  return frame
}
