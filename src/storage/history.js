import { frameRecord, itemRecord, sameFrame, sameItem } from './records.js'
import { packRevision } from './revisions.js'

export const projectVersion = 2

// Each step owns the revisions first used here. Layers store only the middle
// splice between equal prefixes and suffixes. Checkpoints at powers of two
// keep the total number of references linear for a growing list of strokes.
export const checkpoint = (index) => !(index & (index - 1))

function difference(a, b) {
  if (!a?.length || !b?.length) return
  let start = 0,
    end = 0
  const limit = Math.min(a.length, b.length)
  while (start < limit && a[start] === b[start]) start++
  while (end < limit - start && a[a.length - end - 1] === b[b.length - end - 1]) end++
  if (!start && !end) return
  return { patch: [start, a.length - start - end], values: b.slice(start, b.length - end) }
}

// The optional second [start, count] pair splices dividers. Older v2 readers
// require exactly two integers, so they reject these records instead of
// silently opening only the inserted paths, including in IndexedDB.
export function packDividers(layer, prior) {
  const delta = difference(prior.dividers, layer.dividers)
  if (!delta) return
  layer.patch = [...(layer.patch ?? [0, prior.items.length]), ...delta.patch]
  if (delta.values.length) layer.dividers = delta.values
  else delete layer.dividers
}

function pack(frame, previous, index) {
  if (checkpoint(index)) return frame
  const layers = frame.layers.map((layer, i) => {
    const prior = previous.layers[i]
    if (prior?.id !== layer.id) return layer
    const packed = { ...layer }
    const delta = difference(prior.items, layer.items)
    if (delta) {
      packed.patch = delta.patch
      packed.items = delta.values
    }
    packDividers(packed, prior)
    return packed
  })
  return { ...frame, layers }
}

// The working frame is private to a replay. Reuse its arrays so replaying
// thousands of appends does not copy the entire scene for every step.
function applyPatch(values, [start, count], insert) {
  if (insert.length >= 10000) return values.slice(0, start).concat(insert, values.slice(start + count))
  values.splice(start, count, ...insert)
  return values
}

export function expand(frame, previous) {
  const layers = frame.layers.map(({ patch, ...layer }, i) => {
    const prior = previous?.layers[i]
    layer.items = patch ? applyPatch(prior.items, patch, layer.items) : layer.items.slice()
    if (patch?.length === 4) {
      layer.dividers = applyPatch(prior.dividers, patch.slice(2), layer.dividers ?? [])
      if (!layer.dividers.length) delete layer.dividers
    } else if (layer.dividers) layer.dividers = layer.dividers.slice()
    return layer
  })
  return { ...frame, layers }
}

export class History {
  constructor(doc) {
    this.records = []
    this.items = new Map()
    this.last = new Map()
    this.index = -1
    if (doc) this.add(doc)
  }

  read(n) {
    if (n === this.index) return this.frame
    let frame
    for (let i = n ? 2 ** Math.floor(Math.log2(n)) : 0; i <= n; i++)
      frame = expand(this.records[i].frame, frame)
    return frame
  }

  seek(n, frame = this.read(n)) {
    this.frame = frame
    this.index = n
    this.last.clear()
    for (const layer of this.frame.layers)
      for (const ref of layer.items) this.last.set(this.items.get(ref).id, ref)
  }

  add(doc, layerChange) {
    if (this.frame && doc.docId !== this.frame.docId) throw Error('그림이 바뀌었어요.')
    const next = new Map(),
      changed = []
    const frame = frameRecord(doc, (item) => {
      const prev = this.last.get(item.id)
      const prior = this.items.get(prev)
      const r = prior && sameItem(item, prior) ? prev : crypto.randomUUID()
      if (r !== prev) changed.push([r, itemRecord(item, prior)])
      next.set(item.id, r)
      return r
    })
    if (!changed.length && sameFrame(frame, this.frame)) return false
    const items = changed.map(([ref, item]) => {
      const baseRef = this.last.get(item.id)
      return packRevision(ref, item, baseRef, this.items.get(baseRef))
    })
    const record = { frame: pack(frame, this.frame, ++this.index), items }
    if (layerChange) record.layerChange = layerChange
    for (const cut of this.records.splice(this.index, Infinity, record))
      for (const [ref] of cut.items) this.items.delete(ref)
    for (const [ref, item] of changed) this.items.set(ref, item)
    this.frame = frame
    this.last = next
    return true
  }
  get(n = this.index) {
    const f = this.read(n)
    return structuredClone({
      ...f,
      layers: f.layers.map((l) => ({ ...l, items: l.items.map((r) => this.items.get(r)) })),
    })
  }
  step(dir) {
    if (!this.records[this.index + dir]) return
    this.seek(this.index + dir)
    return this.get()
  }
  update(fields) {
    this.records = this.records.map((record) => ({ ...record, frame: { ...record.frame, ...fields } }))
    this.frame = { ...this.frame, ...fields }
  }
  // Renaming applies across undo and redo. Keep the record identities so
  // the database only has to update the header, even for long recordings.
  rename(name) {
    this.renamed = name
    for (const record of this.records) record.frame.name = name
    this.frame.name = name
  }
  copy(fields) {
    const history = new History()
    history.records = this.records
    history.items = new Map(this.items)
    history.seek(this.index)
    history.update(fields)
    return history
  }
  snapshot() {
    // Only names can change in place. Item data and layer arrays are immutable.
    const records = this.records.map((record) => ({ ...record, frame: { ...record.frame } }))
    return { version: projectVersion, records, index: this.index }
  }
}
