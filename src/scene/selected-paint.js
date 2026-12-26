import { edgeScale } from '../effects/edges.js'
import { pickerHex, faceColorKey } from './gradient.js'
import { layerEditable } from './hierarchy.js'
import { colored, recolor } from './object.js'
import { selectedItems } from './selection.js'
import { isPen } from './source.js'

// Store local patch indices, never references to the replaceable patch objects.
// Index -1 denotes the underlying fill.
export function paintFaces(s, all = false, selection) {
  const layer = s.currentLayer
  if (!layerEditable(layer)) return []
  const filter = !all && s.faceSelection
  const items = all || filter ? layer.items : (selection ?? selectedItems(s))
  const result = []
  for (const item of items) {
    if (item.raster || isPen(item) || (filter && !filter.has(item.id))) continue
    const add = (index, source) => {
      if (colored(source.fill) && (!filter || filter.get(item.id).has(index)))
        result.push({ item, index, source })
    }
    if (!item.contourFills) add(-1, item)
    item.patches?.forEach((patch, index) => {
      if (!patch.stroke) add(index, patch)
    })
  }
  return result
}

export function toggleFace(map, id, index) {
  const indices = map.get(id) ?? new Set()
  if (indices.has(index)) indices.delete(index)
  else indices.add(index)
  if (indices.size) map.set(id, indices)
  else map.delete(id)
}

export function selectMatching(s, key) {
  const selected = paintFaces(s)
  const signature = ({ item, source }) => {
    if (key !== 'fill') return source[key] ?? 'plain'
    return faceColorKey(item, source)
  }
  const keys = new Set(selected.map(signature))
  const map = new Map()
  for (const face of paintFaces(s, true))
    if (keys.has(signature(face))) toggleFace(map, face.item.id, face.index)
  s.selected = null
  s.faceSelection = map
}

const materialFields = ['strength', 'character', 'grainScale', 'grainAngle']

// A plain object can collapse its now-identical patches. Keep separate
// paint operations whenever their gradients, textures or edges matter.
export function tintSelection(items, color) {
  const styled = (source) =>
    source.gradient ||
    source.medium ||
    source.look ||
    source.coatOpacity != null ||
    source.underpaint ||
    source.touches ||
    source.fade ||
    source.edgeAlpha ||
    source.offset
  for (const item of items) {
    if (item.raster) continue
    if (!styled(item) && !item.patches?.some(styled)) {
      recolor(item, color)
      continue
    }
    if (colored(item.fill)) item.fill = item.gradient ? pickerHex(color) : color
    else item.stroke = color
    delete item.contourFills
    if (item.patches)
      item.patches = item.patches.map((patch) =>
        patch.stroke && colored(item.fill)
          ? patch
          : { ...patch, fill: patch.gradient ? pickerHex(color) : color },
      )
  }
}

export function changeFaces(faces, key, value) {
  const patches = new Map()
  for (const face of faces) {
    const { item, index } = face
    const target = index < 0 ? item : { ...item.patches[index] }
    if (key === 'medium') {
      if (value === 'plain') {
        delete target.medium
        for (const field of materialFields) delete target[field]
      } else {
        target.medium = value
        target.strength ??= 0.7
      }
    } else if (key === 'look') {
      if (value === 'plain') {
        delete target.look
        delete target.lookStrength
      } else {
        target.look = value
        target.lookStrength ??= 0.5
      }
    } else if (key === 'type') {
      if (value === 'solid') delete target.gradient
      else {
        target.fill = pickerHex(target.fill)
        target.gradient = {
          angle: 0,
          end: target.fill === '#ffffff' ? '#5056e8' : '#ffffff',
          ...target.gradient,
          type: value,
        }
      }
    } else if (['startAlpha', 'endAlpha', 'end', 'angle'].includes(key)) {
      if (!target.gradient) continue
      const g = { ...target.gradient, [key]: value }
      if (key === 'angle' && g.x1 != null) {
        const r = Math.hypot(g.x2 - g.x1, g.y2 - g.y1)
        g.x2 = g.x1 + r * Math.cos((value * Math.PI) / 180)
        g.y2 = g.y1 + r * Math.sin((value * Math.PI) / 180)
      }
      target.gradient = g
    } else if (key === 'fade') target.fade = value / edgeScale(item)
    else if (key === 'fill') target.fill = target.gradient ? pickerHex(value) : value
    else if (materialFields.includes(key) && !target.medium) continue
    else if (key === 'lookStrength' && !target.look) continue
    else target[key] = value
    if (index >= 0) {
      if (!patches.has(item)) patches.set(item, item.patches.slice())
      patches.get(item)[index] = target
      face.source = target
    }
  }
  for (const [item, next] of patches) item.patches = next
}
