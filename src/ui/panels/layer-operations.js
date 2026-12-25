import { appendGuides } from '../../scene/part-groups.js'
import { groupPath, layerEditable, pruneGroups, writeGroups } from '../../scene/hierarchy.js'
import { transformDivider } from '../../scene/model.js'
import { intersectWithBase, clipMergeWarning } from '../../scene/clip-merge.js'

// Siblings can move independently without changing their shared mask.
export function clippingBases(layers) {
  const bases = new Map()
  let base
  for (const layer of layers) {
    if (layer.clip) bases.set(layer, base)
    else base = layer
  }
  return bases
}

export function detachBrokenClips(layers, bases) {
  let detached = 0
  let base
  for (const layer of layers) {
    if (layer.clip && (!base || (bases.has(layer) && bases.get(layer) !== base))) {
      delete layer.clip
      detached++
    }
    if (!layer.clip) base = layer
  }
  return detached
}

export function shiftLayers(layers, ids, direction) {
  const ordered = layers.slice()
  const up = direction === 1
  for (let i = up ? ordered.length - 2 : 1; i >= 0 && i < ordered.length; i += up ? -1 : 1) {
    const j = i + direction
    if (ids.has(ordered[i].id) && !ids.has(ordered[j].id)) {
      ;[ordered[i], ordered[j]] = [ordered[j], ordered[i]]
    }
  }
  return ordered.some((l, i) => l !== layers[i]) ? ordered : null
}

export function translationWarning(layers) {
  if (layers.some((l) => !layerEditable(l))) return '선택한 레이어를 모두 표시하고 잠금을 해제하세요.'
  if (!layers.some((l) => l.items.length || l.dividers?.length))
    return '이동할 그림이나 밑그림이 없어요.'
  return ''
}

// Use canvas coordinates, independent of each item's local rotation and
// scale. Keep guide order so that every part still owns the same indices.
export function translateLayers(layers, dx, dy) {
  if (translationWarning(layers) || !Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy))
    return false
  const move = { a: 1, b: 0, c: 0, d: 1, e: dx, f: dy }
  const paths = layers.map((l) => l.dividers?.map((d) => transformDivider(d, move)))
  for (const [i, layer] of layers.entries()) {
    if (paths[i]) layer.dividers = paths[i]
    for (const item of layer.items) {
      const [a, b, c, d, x, y] = item.m ?? [1, 0, 0, 1, 0, 0]
      item.m = [a, b, c, d, x + dx, y + dy]
    }
  }
  return true
}

export function deleteLayers(state, ids) {
  const { doc, currentLayer } = state
  const removed = doc.layers.filter((l) => ids.has(l.id))
  if (!removed.length || removed.length === doc.layers.length || removed.some((l) => l.locked)) return
  const rest = doc.layers.filter((l) => !ids.has(l.id))
  if (ids.has(currentLayer.id)) {
    const index = doc.layers.indexOf(currentLayer)
    const next = doc.layers.slice(index + 1).find((l) => !ids.has(l.id)) ?? rest.at(-1)
    state.pin = next.id
  }
  doc.layers = rest
  pruneGroups(doc)
}

export function mergeWarning(layers, index) {
  if (index < 1) return '아래 레이어가 없어요.'
  const pair = layers.slice(index - 1, index + 1)
  if (pair.some((l) => l.locked || !l.visible)) return '두 레이어를 표시하고 잠금을 해제하세요.'
  const [lower, upper] = pair
  if (!upper.clip && (lower.clip || layers[index + 1]?.clip)) return '연결된 클리핑을 먼저 해제하세요.'
  if (pair.some((l) => l.blend !== 'normal' || l.opacity !== 1))
    return '두 레이어를 일반 모드, 불투명도 100%로 설정하세요.'
  return upper.clip && !lower.clip ? clipMergeWarning(lower, upper) : ''
}

export function mergeDown(state) {
  const { layers } = state.doc
  const index = layers.indexOf(state.currentLayer)
  const warning = mergeWarning(layers, index)
  if (warning) return warning
  const lower = layers[index - 1]
  const upper = layers[index]
  const items = upper.clip && !lower.clip ? intersectWithBase(lower, upper) : upper.items
  if (!items) return '밑색 경계를 계산할 수 없어 두 레이어를 유지했어요.'
  layers.splice(index, 1)
  lower.items = lower.items.concat(items)
  if (items.length !== upper.items.length) pruneGroups(state.doc)
  if (upper.dividers?.length) appendGuides(lower, upper.dividers, upper.parts)
  state.pin = lower.id
}

export function duplicateLayers(doc, selected) {
  const groups = new Map()
  const copies = []
  const ordered = []
  let chain = []
  for (const source of doc.layers) {
    if (!source.clip) {
      ordered.push(...chain)
      chain = []
    }
    ordered.push(source)
    if (!selected.has(source.id)) continue
    const copy = structuredClone(source)
    copy.id = crypto.randomUUID()
    copy.name = `${source.name} 복사본`
    copy.role = 'custom'
    for (const item of copy.items) {
      item.id = crypto.randomUUID()
      writeGroups(
        item,
        groupPath(item).map((group) => {
          if (!groups.has(group)) groups.set(group, crypto.randomUUID())
          return groups.get(group)
        }),
      )
    }
    copies.push(copy)
    chain.push(copy)
  }
  doc.layers = ordered.concat(chain)
  pruneGroups({ layers: copies })
  return copies
}

export function moveLayer(layers, sourceId, targetId, above, checked) {
  const ids = checked?.has(sourceId) ? checked : new Set([sourceId])
  const moving = layers.filter((l) => ids.has(l.id))
  const rest = layers.filter((l) => !ids.has(l.id))
  const target = rest.findIndex((l) => l.id === targetId)
  if (!moving.length || target < 0) return false
  rest.splice(target + Number(above), 0, ...moving)
  if (rest.every((l, i) => l === layers[i])) return false
  layers.splice(0, layers.length, ...rest)
  return true
}
