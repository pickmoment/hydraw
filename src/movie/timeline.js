import { isPen, refresh } from '../scene/source.js'
import { withoutWorkOnlyPhotos } from '../scene/photo-mode.js'
import paper from 'paper'

function reveal(doc, count) {
  return {
    ...doc,
    layers: doc.layers.map((layer) => {
      if (!layer.visible || !layer.opacity) return layer
      const items = layer.items.slice(0, Math.max(0, count))
      count -= layer.items.length
      return { ...layer, items }
    }),
  }
}

function findNewStroke(before, after) {
  const existing = new Set(before.layers.flatMap((layer) => layer.items.map((item) => item.id)))
  for (const [layerIndex, layer] of after.layers.entries()) {
    if (!layer.visible || !layer.opacity) continue
    const index = layer.items.findIndex((item) => isPen(item) && !existing.has(item.id))
    if (index >= 0) return { layerIndex, index, item: layer.items[index] }
  }
  return null
}

function drawStrokeTo(doc, stroke, fraction) {
  const { layerIndex, index, item } = stroke
  const position = fraction * ((item.points?.length ?? 1) - 1)
  const integer = Math.floor(position)
  const part = item.points?.slice(0, integer + 1)
  const next = item.points?.[integer + 1]
  if (next && position > integer) {
    const start = part.at(-1)
    const end = { ...start }
    for (const key of ['x', 'y', 'p', 'tiltX', 'tiltY', 't']) {
      if (Number.isFinite(next[key]) && Number.isFinite(start[key])) {
        end[key] += (next[key] - start[key]) * (position - integer)
      }
    }
    part.push(end)
  }
  const layers = doc.layers.slice()
  const items = layers[layerIndex].items.slice()
  const interim = { ...item, points: part }
  if (item.penMode === 'bezier' || item.penMode === 'edited') {
    const path = new paper.Path({ pathData: item.spine, insert: false })
    if (path.closed) path.splitAt(0)
    path.splitAt(path.length * Math.max(0.0001, fraction))
    interim.spine = path.pathData
  }
  refresh(interim)
  items[index] = interim
  layers[layerIndex] = { ...layers[layerIndex], items }
  return { ...doc, layers }
}

function* photoRevisions(history) {
  if (!history.records) return
  for (let index = 0; index <= history.index; index++) {
    for (const [ref, fields] of history.records[index].items) {
      const item = history.items?.get(ref) ?? fields
      if (item.raster) yield item
    }
  }
}

function latestWorkOnlyPhotos(photos) {
  // Carry the last setting through earlier scenes, even if the photo was deleted later.
  const excluded = new Set()
  for (const photo of photos) {
    if (photo.workOnly) excluded.add(photo.id)
    else excluded.delete(photo.id)
  }
  return excluded
}

export function replayPhotoItems(history) {
  const photos = [...photoRevisions(history)]
  const excluded = latestWorkOnlyPhotos(photos)
  return photos.filter((photo) => !photo.workOnly && !excluded.has(photo.id))
}

export function timeline(history) {
  const excluded = latestWorkOnlyPhotos(photoRevisions(history))
  const get = (index) => withoutWorkOnlyPhotos(history.get(index), excluded)
  const end = history.index
  const initial = get(0)
  const final = end ? get(end) : initial
  const initialItems = initial.layers.reduce(
    (count, layer) => count + (layer.visible && layer.opacity ? layer.items.length : 0),
    0,
  )
  const intro = initialItems ? Math.min(4000, 460 + initialItems * 96) : 240
  const step = end ? Math.min(480, 6100 / end) : 0
  const finish = intro + end * step
  const duration = finish + 850
  let pair

  function read(index) {
    if (!index) return initial
    if (index === end) return final
    if (index === pair?.index) return pair.before
    if (pair && index === pair.index + 1) return pair.after
    return get(index)
  }

  return {
    final,
    duration,
    frameAt(time) {
      if (time >= finish) return { doc: final, finished: true }
      if (time < intro) {
        const progress = Math.max(0, (time - 180) / (intro - 180))
        return { doc: reveal(initial, Math.floor(progress * (initialItems + 1))) }
      }
      const position = (time - intro) / step
      const index = Math.min(end - 1, Math.floor(position))
      if (pair?.index !== index) {
        const before = read(index)
        const after = read(index + 1)
        pair = { index, before, after, stroke: findNewStroke(before, after) }
      }
      const amount = position - index
      if (amount >= 0.94) return { doc: pair.after }
      if (pair.stroke) return { doc: drawStrokeTo(pair.after, pair.stroke, amount / 0.94) }
      return { doc: amount < 0.25 ? pair.before : pair.after }
    },
  }
}
