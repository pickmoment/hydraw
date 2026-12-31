import { frameRecord, itemRecord, sameFrame, sameItem } from '../storage/records.js'
import { restoreHistory } from '../storage/project.js'
import { motionDoc, shiftMotion, validMotion } from './motion.js'
import { withoutWorkOnlyPhotos } from '../scene/photo-mode.js'
import { stepFrame, validNodeEase } from './easing.js'
import { entrances, tweenCel } from './node-motion.js'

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

// A drawing holds unless the following key requests node interpolation.
export function held(track, index) {
  return track.findLast((c) => c.index <= index) ?? empty
}
export function drawingAt(track, index, base) {
  const i = track.findLastIndex((c) => c.index <= index)
  if (i < 0) return empty
  const start = track[i],
    end = track[i + 1]
  return start.index < index && end?.nodeEase ? tweenCel(start, end, index, base) : start
}
export function frameAt({ base, tracks }, index) {
  return {
    ...base,
    layers: base.layers.map((layer, i) => {
      const { items, dividers, parts } = drawingAt(tracks[i], index, base)
      return { ...layer, items, ...(dividers?.length && { dividers }), ...(parts?.length && { parts }) }
    }),
  }
}

// Render-only frames from one immutable movie. Retain just the last exposure.
// Compare after motion so even a held cel follows camera and opacity keys.
export function playbackFrames(movie) {
  let lastIndex, previous, picture
  return (index) => {
    if (index === lastIndex) return picture
    const doc = motionDoc(frameAt(movie, index), movie.motion, index)
    lastIndex = index
    if (
      previous &&
      doc.layers.every((layer, i) => {
        const old = previous.layers[i]
        return (
          layer.items === old.items && layer.visible === old.visible && layer.opacity === old.opacity
        )
      })
    )
      return picture
    previous = doc
    picture = withoutWorkOnlyPhotos(doc)
    return picture
  }
}

function put(track, cel) {
  return [...track.filter((c) => c.index !== cel.index), cel].sort((a, b) => a.index - b.index)
}

const validEntrance = (value) => typeof value === 'string' && Object.hasOwn(entrances, value)

// The destination owns the transition from its immediate predecessor.
// A new span on a held frame pins its start, leaving earlier timing intact.
export function nodeMotion(movie, row, from, to, mode, entrance) {
  const track = movie.tracks[row]
  if (
    !track ||
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    from >= movie.count ||
    to <= from ||
    to >= maxFrames ||
    !validNodeEase(mode) ||
    (entrance !== undefined && !validEntrance(entrance))
  )
    return movie
  const source = held(track, from)
  const next = track.find((c) => c.index > from)
  if (next && next.index < to) return movie
  const existing = next?.index === to
  entrance ??= existing && next.nodeEase ? (next.entrance ?? 'cut') : 'fade'
  if (existing) {
    if ((source.index ?? 0) !== from) return movie
    if (
      JSON.stringify(next.nodeEase ?? 'hold') === JSON.stringify(mode) &&
      (mode === 'hold' || (next.entrance ?? 'cut') === entrance)
    )
      return movie
  } else if (mode === 'hold' || next?.nodeEase || to - from < 2) {
    return movie
  }
  const tracks = movie.tracks.slice()
  const start =
    source.index === from
      ? track
      : put(track, { ...source, index: from, nodeEase: undefined, entrance: undefined })
  const dest = existing ? next : source
  tracks[row] = put(start, {
    ...dest,
    index: to,
    nodeEase: mode === 'hold' ? undefined : mode,
    entrance: mode === 'hold' ? undefined : entrance,
  })
  return { ...movie, tracks, count: Math.max(movie.count, to + 1) }
}

// A newly painted in-between already includes the original position at that
// time. Keep one arc or one cut across the two shorter spans.
function putDrawing(track, cel) {
  const ease = cel.nodeEase
  if (ease?.type !== 'jump' && ease?.type !== 'step') return put(track, cel)
  const start = held(track, cel.index)
  if (start.index === cel.index) return put(track, cel)
  const end = track.find((c) => c.index > cel.index)
  const from = start.index,
    to = end.index
  function part(a, b) {
    if (ease.type === 'jump') {
      // The deviation of a parabola from its chord scales with duration squared.
      const height = ease.height * ((b - a) / (to - from)) ** 2
      return { type: 'jump', height: Math.max(0.001, +height.toFixed(3)) }
    }
    const cut = stepFrame(from, to, ease.at)
    // Round down to the dialog's 0.1% resolution so we never miss the cut frame.
    const at = cut > a && cut <= b ? Math.floor((1000 * (cut - a)) / (b - a)) / 1000 : 1
    return { type: 'step', at }
  }
  const updated = put(track, { ...end, nodeEase: part(cel.index, to) })
  return put(updated, { ...cel, nodeEase: part(from, cel.index) })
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
    const before = drawingAt(track, index, movie.base)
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
    return putDrawing(track, {
      index,
      items,
      dividers: dividers?.slice(),
      parts: structuredClone(parts),
      ...(before.index === index &&
        before.nodeEase && { nodeEase: before.nodeEase, entrance: before.entrance }),
    })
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
    const { items, dividers, parts } =
      action === 'duplicate' ? drawingAt(track, index - 1, movie.base) : empty
    tracks[layerIndex] = put(track, { items, dividers, parts, index })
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
    return track.map(({ index, items, parts, dividers, nodeEase, entrance }, j) => {
      check(nodeEase === undefined || (nodeEase !== 'hold' && validNodeEase(nodeEase)))
      check(entrance === undefined || (nodeEase && validEntrance(entrance)))
      check(Number.isInteger(index) && index >= 0 && index < count && (!j || index > track[j - 1].index))
      const layer = { ...clean.layers[i], items, parts, dividers }
      const cel = readDrawing({ ...clean, layers: [layer] }).layers[0]
      return {
        index,
        items: cel.items,
        parts: cel.parts,
        dividers: cel.dividers,
        ...(nodeEase && { nodeEase }),
        ...(entrance && { entrance }),
      }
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
