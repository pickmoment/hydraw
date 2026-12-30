import { id } from './model.js'
import { evaluate, colored } from './object.js'
import { materialize } from './geometry.js'
import { layerEditable } from './hierarchy.js'
import { prepareSimplification, simplifyPath } from '../geometry/simplify.js'
import { editPath, isPen, setEditPath } from './source.js'
import { selectedItems } from './selection.js'
import { clamp } from '../geometry/common.js'

function pathScale(item) {
  const [a, b, c, d] = item.m ?? [1, 0, 0, 1]
  const scale = (Math.hypot(a + d, b - c) + Math.hypot(a - d, b + c)) / 2
  return Math.max(scale, 1e-6)
}

// Compute on demand in document pixels, independent of zoom and rotation.
const plans = new WeakMap()
const strengthStep = 5
function nodeReduction(item, source, strength) {
  const scale = pathScale(item)
  const level = Math.floor(clamp(strength, 1, 100) / strengthStep)
  let entry = plans.get(item)
  if (!entry || entry.source !== source || entry.scale !== scale) {
    entry = { source, scale, levels: [] }
    plans.set(item, entry)
  }
  if (level < entry.levels.length) return entry.levels[level]
  try {
    const solve = prepareSimplification(source)
    let best = entry.levels.at(-1)
    for (let step = entry.levels.length; step <= level; step++) {
      const fraction = (Math.max(1, step * strengthStep) - 1) / 99
      const tolerance = (0.25 * 32 ** fraction) / scale
      const maxSpan = 2 + Math.floor(10 * fraction)
      let candidate = solve(tolerance, maxSpan)
      if (candidate.before === candidate.after && (!best || best.before === best.after)) {
        candidate = solve(tolerance)
      }
      // An aggressive fit can be rejected by the outline checks. Keep the
      // best valid result from this or any lower strength on the same path.
      if (!best || candidate.after < best.after) best = candidate
      entry.levels.push(best)
    }
    return best
  } catch {
    return entry.levels.at(-1) ?? null
  }
}

function reductionTargets(state) {
  if (!state.sketching) return selectedItems(state)
  const edit = state.dividerEdit
  return edit && edit.layer === state.currentLayer && layerEditable(edit.layer) ? [edit] : []
}

export function previewNodeReduction(state, items = reductionTargets(state)) {
  let before = 0,
    after = 0
  const edits = []
  const editingCut = state.mode === 'cuts'
  const cutIndex = editingCut ? state.cutIndex : undefined
  if (editingCut && (items.length !== 1 || cutIndex === undefined)) return { before, after, edits }
  for (const item of items) {
    if ((item.text || item.raster) && !editingCut) continue
    const source = editPath(item, cutIndex)
    const plan = source && nodeReduction(item, source, state.simplify)
    if (!plan) continue
    before += plan.before
    after += plan.after
    if (plan.after < plan.before) edits.push({ item, d: plan.d, cutIndex })
  }
  return { before, after, edits }
}

export function reduceSelectedNodes(state) {
  const { before, after, edits } = previewNodeReduction(state)
  for (const { item, d, cutIndex } of edits) setEditPath(item, d, cutIndex)
  return { before, after }
}

export function canBake(i) {
  return !i.raster && colored(i.fill) && !(colored(i.stroke) && i.width > 0)
}

export function pathPieces(item, split) {
  if (!canBake(item)) return null
  const { paints, geometry, texture, ink } = evaluate(item)
  const parts = []
  // Distinct contour colors already represent disconnected components.
  // Resolve each color with its own holes before rebuilding contour indices.
  for (const paint of paints) {
    if (paint.index != null) continue
    const components = materialize(
      item.contourFills ? { d: paint.d, rule: paint.rule, cuts: geometry.hardCuts } : item,
    )
    if (!components) return null
    for (const { d } of components) parts.push({ d, fill: paint.color })
  }
  if (!parts.length) return []
  const build = (group) => {
    const piece = { id: split ? id() : item.id, d: group.map((p) => p.d).join(''), fill: group[0].fill }
    if (item.m) piece.m = item.m.slice()
    if (geometry.softCuts.length) {
      piece.cuts = geometry.softCuts.map((c) => c.d)
      piece.cutEdges = geometry.softCuts.map(({ fade, remaining }) => ({ fade, remaining }))
    }
    if (item.gradient) piece.gradient = { ...item.gradient }
    for (const key of [
      'medium',
      'strength',
      'character',
      'grainScale',
      'grainAngle',
      'look',
      'lookStrength',
      'offset',
      'fade',
      'edgeAlpha',
      'coatOpacity',
    ])
      if (item[key] != null) piece[key] = item[key]
    if (item.touches) piece.touches = structuredClone(item.touches)
    if (item.underpaint) piece.underpaint = structuredClone(item.underpaint)
    if (item.opacity != null) piece.opacity = item.opacity
    if (texture) piece.texture = texture
    if (texture && ink) piece.textureKind = 'ink'
    if (item.groups) piece.groups = item.groups.slice()
    if (item.patches) piece.patches = structuredClone(item.patches)
    if (group.some((p) => p.fill !== piece.fill))
      piece.contourFills = group.flatMap((p) => Array(p.d.split('M').length - 1).fill(p.fill))
    if (!split && isPen(item)) {
      // The pen renderer samples its outline for painting. Fit those samples
      // into editable curves while staying within a fraction of a document pixel.
      try {
        piece.d = simplifyPath(piece.d, 0.35 / pathScale(item)).d
      } catch {
        // The materialized outline is still usable if curve fitting fails.
      }
    }
    return piece
  }
  return split ? parts.map((part) => build([part])) : [build(parts)]
}

// Text conversion, source separation and shape operations share one splice.
// Select a single result so the user can move that piece immediately.
export function replaceObject(s, item, pieces, selected = 0) {
  const layer = s.doc.layers.find((l) => l.items.includes(item))
  if (!layer || !layerEditable(layer, s.pin) || s.selected !== item.id || !pieces?.length) return false
  layer.items.splice(layer.items.indexOf(item), 1, ...pieces)
  s.selected = pieces.at(selected).id
  s.mode = 'move'
  return true
}
