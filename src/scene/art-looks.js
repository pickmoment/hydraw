import paper from 'paper'
import { colored } from './object.js'
import { layerEditable, visiblePaintLayers } from './hierarchy.js'
import { eraserPath } from '../geometry/stroke.js'
import { reducePoints } from '../geometry/common.js'

// SVG import preserves CSS color names. Canvas serializes opaque sRGB
// colors as six-digit hex, leaving translucent paint distinguishable.
let probe
function pigment(color) {
  if (/^#[\da-f]{6}$/i.test(color)) return color.toLowerCase()
  if (/^#[\da-f]{3}$/i.test(color)) return color.toLowerCase().replace(/[\da-f]/g, '$&$&')
  if (typeof document === 'undefined') return color
  probe ??= document.createElement('canvas').getContext('2d')
  probe.fillStyle = 'transparent'
  probe.fillStyle = color
  return probe.fillStyle
}

// A patch and the base below it are independently editable. Use the same
// source object for picking, selection, preview and the final change.
export function lookFaces(doc, layerId) {
  const faces = new Map()
  const colors = new Map()
  function add(item, source, color) {
    if (!colored(color)) return
    const g = source.gradient
    const key = JSON.stringify([
      pigment(color),
      item.opacity ?? 1,
      source.coatOpacity ?? 1,
      g && [g.type, g.end.toLowerCase(), g.startAlpha ?? 1, g.endAlpha ?? 1],
    ])
    if (!colors.has(key)) colors.set(key, [])
    const group = colors.get(key)
    group.push(source)
    faces.set(source, { item, group })
  }
  for (const layer of visiblePaintLayers(doc.layers)) {
    if (!layerEditable(layer, layerId)) continue
    for (const item of layer.items) {
      if (!item.d || item.raster || item.opacity === 0) continue
      // A multicolor glyph has no per-contour look field.
      if (!item.contourFills) add(item, item, item.fill)
      for (const patch of item.patches ?? []) if (!patch.stroke) add(item, patch, patch.fill)
    }
  }
  return faces
}

function flat(coat) {
  return !(
    coat.gradient ||
    coat.medium ||
    coat.touches?.length ||
    coat.underpaint?.length ||
    coat.fade ||
    coat.offset ||
    coat.coatOpacity < 1
  )
}

// A fresh patch must not cover different pigment or increase translucency.
// The renderer clips it to its parent before painting the outline on top.
export function brushable(item) {
  return (
    /^#[\da-f]{6}$/i.test(pigment(item.fill)) &&
    !item.contourFills &&
    !item.texture &&
    !item.penStyle?.grain &&
    !(item.opacity < 1) &&
    flat(item) &&
    (item.patches ?? []).every((p) => p.stroke || (p.fill === item.fill && flat(p)))
  )
}

// Unite round segments before saving an even-odd mask. Doubling back should
// neither punch a hole nor stack translucent edges. Work in document units
// so that a stretched or rotated face still receives a circular brush.
export function brushMask(item, samples, width, previous) {
  const points = reducePoints(samples, width / 45)
  const paths = []
  for (let i = 0; i < Math.max(1, points.length - 1); i++) {
    const pathData = eraserPath(points.slice(i, i + 2), width, 0)
    paths.push(new paper.CompoundPath({ pathData, insert: false }))
  }
  const first = paths.shift()
  let mask = paths.length ? first.unite(paths, { insert: false }) : first
  if (item.m) {
    const inverse = new paper.Matrix(...item.m).inverted()
    if (!inverse) return
    mask.transform(inverse)
  }
  if (previous) {
    const before = new paper.CompoundPath({ pathData: previous, fillRule: 'evenodd', insert: false })
    mask = mask.unite(before, { insert: false })
  }
  const d = mask.getPathData(null, 9)
  if (d && !/NaN|Infinity/.test(d)) return d
}

function styled(source, style) {
  if (style.look === 'plain') {
    if (source.look == null && source.lookStrength == null) return source
    const copy = { ...source }
    delete copy.look
    delete copy.lookStrength
    return copy
  }
  if (source.look === style.look && (source.lookStrength ?? 0.5) === style.lookStrength) return source
  return { ...source, ...style }
}

// Share unedited paths, materials and layers even in a large traced picture.
// Returning the original document identifies a no-op without a history write.
export function lookPreview(doc, style, scope, selected, masks) {
  if (scope === 'all') return styled(doc, style)
  const brush = scope === 'brush'
  if (!(brush ? masks : selected).size) return doc
  let changed = false
  const layers = doc.layers.map((layer) => {
    if (!layerEditable(layer)) return layer
    let edited = false
    const items = layer.items.map((item) => {
      let next = item
      if (brush) {
        if (!masks.has(item) || !brushable(item)) return item
        if (!item.patches?.length && styled(item, style) === item) return item
        const patch = styled({ d: masks.get(item), fill: item.fill }, style)
        next = { ...item, patches: [...(item.patches ?? []), patch] }
      } else {
        if (selected.has(item)) next = styled(item, style)
        if (item.patches?.some((p) => selected.has(p))) {
          const patches = item.patches.map((p) => (selected.has(p) ? styled(p, style) : p))
          if (patches.some((p, i) => p !== item.patches[i])) next = { ...next, patches }
        }
      }
      if (next !== item) changed = edited = true
      return next
    })
    return edited ? { ...layer, items } : layer
  })
  return changed ? { ...doc, layers } : doc
}
