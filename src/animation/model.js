import { frameRecord, itemRecord, sameFrame, sameItem } from '../storage/records.js'
import { restoreHistory } from '../storage/project.js'
import { shiftMotion, validMotion } from './motion.js'

export const maxFrames = 600
export const rates = [6, 8, 12, 24]
const empty = { items: [] }
const metadata = (doc) =>
  frameRecord(
    {
      ...doc,
      layers: doc.layers.map((l) => ({ ...l, items: [], dividers: undefined, parts: undefined })),
    },
    itemRecord,
  )

export function createAnimation(source) {
  const base = metadata(source)
  base.docId = crypto.randomUUID()
  base.name = source.name === '제목 없는 그림' ? '새 애니메이션' : source.name + ' 애니메이션'
  const tracks = frameRecord(source, itemRecord).layers.map(({ items, dividers, parts }) => [
    { index: 0, items, dividers, parts },
  ])
  return { version: 1, base, tracks, count: 24, fps: 12, loop: true, motion: {}, audio: null }
}

// Keys hold until the next drawing. The editor always receives a private working copy.
export function held(track, index) {
  return track.findLast((c) => c.index <= index) ?? empty
}
export function frameAt({ base, tracks }, index) {
  return {
    ...base,
    layers: base.layers.map((layer, i) => {
      const { items, dividers, parts } = held(tracks[i], index)
      return { ...layer, items, ...(dividers?.length && { dividers }), ...(parts?.length && { parts }) }
    }),
  }
}

function put(track, cel) {
  return [...track.filter((c) => c.index !== cel.index), cel].sort((a, b) => a.index - b.index)
}

// Only fork cels whose actual artwork changed. A layer rename, lock or reorder
// updates the shared layer list without creating drawing keys.
export function capture(movie, doc, index) {
  const base = metadata(doc)
  let changed = !sameFrame(base, movie.base)
  const photos = new Map()
  const prior = new Map(movie.base.layers.map((layer, i) => [layer.id, movie.tracks[i]]))
  const tracks = doc.layers.map((layer) => {
    const track = prior.get(layer.id) ?? []
    const before = held(track, index)
    const byId = new Map(before.items.map((item) => [item.id, item]))
    const items = layer.items.map((item) => {
      const saved = byId.get(item.id)
      if (saved?.raster && !saved.wash && !!saved.workOnly !== !!item.workOnly)
        photos.set(item.id, !!item.workOnly)
      return saved && sameItem(saved, item) ? saved : itemRecord(item)
    })
    const dividers = layer.dividers?.length ? layer.dividers : undefined
    const parts = layer.parts?.length ? layer.parts : undefined
    if (
      prior.has(layer.id) &&
      items.length === before.items.length &&
      items.every((item, i) => item === before.items[i]) &&
      JSON.stringify(dividers) === JSON.stringify(before.dividers) &&
      JSON.stringify(parts) === JSON.stringify(before.parts)
    )
      return track
    changed = true
    return put(track, { index, items, dividers: dividers?.slice(), parts: structuredClone(parts) })
  })
  if (!changed) return movie
  // A photo marked for reference must also disappear from earlier frames.
  if (photos.size)
    for (const [i, track] of tracks.entries()) {
      tracks[i] = track.map((cel) => {
        if (!cel.items.some((item) => photos.has(item.id))) return cel
        return {
          ...cel,
          items: cel.items.map((item) =>
            photos.has(item.id) ? { ...item, workOnly: photos.get(item.id) || undefined } : item,
          ),
        }
      })
    }
  return { ...movie, base, tracks }
}

export function editCel(movie, layerIndex, index, action) {
  const tracks = movie.tracks.slice()
  const track = tracks[layerIndex]
  if (action === 'clear') {
    tracks[layerIndex] = track.filter((c) => c.index !== index)
    if (track.length === tracks[layerIndex].length) return movie
  } else {
    const source = action === 'duplicate' ? held(track, index - 1) : empty
    tracks[layerIndex] = put(track, { ...source, index })
  }
  return { ...movie, tracks, count: Math.max(movie.count, index + 1) }
}

export function changeLength(movie, index, delta) {
  const count = movie.count + delta
  if (!Number.isInteger(count) || count < 1 || count > maxFrames || !delta) return movie
  if (index === movie.count && delta > 0) return { ...movie, count }
  const tracks = movie.tracks.map((track) => {
    const next = track
      .filter((c) => delta > 0 || c.index < index || c.index >= index - delta)
      .map((c) => (c.index < index ? c : { ...c, index: c.index + delta }))
    // Removing time from the start of a held drawing shortens its exposure.
    // Removing just the drawing itself is a separate "clear" operation.
    if (delta < 0 && index < count) {
      const exposed = held(track, index - delta)
      if (exposed.index >= index && exposed.index < index - delta)
        return put(next, { ...exposed, index })
    }
    return next
  })
  return { ...movie, tracks, count, motion: shiftMotion(movie.motion, index, delta) }
}

function check(ok) {
  if (!ok) throw Error('올바른 Hydraw 애니메이션 파일을 선택하세요.')
}

// Reuse the drawing reader for full validation of editable paths, text,
// photos, layer settings and sketch part indices, including unvisited cels.
function readDrawing(doc) {
  const items = []
  const layers = doc.layers.map((layer) => {
    check(Array.isArray(layer.items))
    return {
      ...layer,
      items: layer.items.map((item) => {
        const ref = String(items.length)
        items.push([ref, item])
        return ref
      }),
    }
  })
  return restoreHistory([{ items, frame: { ...doc, layers } }], 0).get()
}

export function readAnimation(data) {
  const { version, base, tracks, count, fps, loop, motion, audio } = data
  check(
    version === 1 &&
      Number.isInteger(count) &&
      count >= 1 &&
      count <= maxFrames &&
      rates.includes(fps) &&
      typeof loop === 'boolean' &&
      validMotion(motion, count),
  )
  check(
    audio === null ||
      (typeof audio?.name === 'string' &&
        typeof audio.data === 'string' &&
        audio.data.length <= Math.ceil((20 * 1024 * 1024) / 3) * 4 + 100 &&
        /^data:audio\/[a-z\d.+-]+;base64,[a-z\d+/]+=*$/i.test(audio.data)),
  )
  check(Array.isArray(base?.layers) && Array.isArray(tracks) && tracks.length === base.layers.length)
  const clean = metadata(readDrawing(base))
  const drawings = tracks.map((track, i) => {
    check(Array.isArray(track) && track.length <= count)
    return track.map(({ index, items, parts, dividers }, j) => {
      check(Number.isInteger(index) && index >= 0 && index < count && (!j || index > track[j - 1].index))
      const layer = { ...clean.layers[i], items, parts, dividers }
      const cel = readDrawing({ ...clean, layers: [layer] }).layers[0]
      return { index, items: cel.items, parts: cel.parts, dividers: cel.dividers }
    })
  })
  return { version, base: clean, tracks: drawings, count, fps, loop, motion, audio }
}

// Immutable snapshots share held drawings and unchanged vector items. Cursor
// navigation stays out of undo history, while undo returns to the edited time.
export class AnimationHistory {
  constructor(movie) {
    this.movie = movie
    this.index = 0
    this.undo = []
    this.redo = []
  }
  get frame() {
    return frameAt(this.movie, this.index)
  }
  get() {
    const doc = structuredClone(this.frame)
    // A transferred item can appear again if independent holds are extended.
    const ids = new Set()
    for (const layer of doc.layers)
      for (const item of layer.items) {
        if (ids.has(item.id)) item.id = crypto.randomUUID()
        ids.add(item.id)
      }
    return doc
  }
  set(movie, index = this.index) {
    if (movie === this.movie) return false
    this.undo.push({ before: this.movie, from: this.index, after: movie, to: index })
    if (this.undo.length > 150) this.undo.shift()
    this.redo.length = 0
    this.movie = movie
    this.index = index
    return true
  }
  canStep(dir) {
    return !!(dir < 0 ? this.undo : this.redo).length
  }
  step(dir) {
    if (!this.canStep(dir)) return false
    const back = dir < 0
    const entry = (back ? this.undo : this.redo).pop()
    ;(back ? this.redo : this.undo).push(entry)
    this.movie = back ? entry.before : entry.after
    this.index = back ? entry.from : entry.to
    return true
  }
}
