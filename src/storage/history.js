import { frameRecord, itemRecord, sameItem } from './records.js'

// Each step owns the revisions first used here. Layers store only the middle
// splice between equal prefixes and suffixes. Checkpoints at powers of two
// keep the total number of references linear for a growing list of strokes.
function pack(frame, previous, index) {
  if (!index || !(index & (index - 1))) return frame
  const layers = frame.layers.map((layer, i) => {
    const prior = previous.layers[i]
    if (prior?.id !== layer.id || !prior.items.length) return layer
    const a = prior.items,
      b = layer.items
    let start = 0,
      end = 0
    const limit = Math.min(a.length, b.length)
    while (start < limit && a[start] === b[start]) start++
    while (end < limit - start && a[a.length - end - 1] === b[b.length - end - 1]) end++
    if (!start && !end) return layer
    return { ...layer, patch: [start, a.length - start - end], items: b.slice(start, b.length - end) }
  })
  return { ...frame, layers }
}

// The working frame is private to a replay. Reuse its arrays so replaying
// thousands of appends does not copy the entire scene for every step.
function expand(frame, previous) {
  const layers = frame.layers.map(({ patch, ...layer }, i) => {
    if (patch === undefined) return { ...layer, items: layer.items.slice() }
    const prior = previous?.layers[i]
    const [start, count] = patch
    if (
      prior?.id !== layer.id ||
      !Number.isInteger(start) ||
      !Number.isInteger(count) ||
      start < 0 ||
      count < 0 ||
      start + count > prior.items.length ||
      !Array.isArray(layer.items)
    )
      throw Error('저장된 편집 기록이 올바르지 않아요.')
    let items = prior.items
    if (layer.items.length < 10000) items.splice(start, count, ...layer.items)
    else items = items.slice(0, start).concat(layer.items, items.slice(start + count))
    return { ...layer, items }
  })
  return { ...frame, layers }
}

export class History {
  constructor(doc, stored) {
    this.records = []
    this.items = new Map()
    this.last = new Map()
    this.index = -1
    if (!stored) {
      this.add(doc)
      return
    }
    const items = new Map(stored.items)
    for (const frame of stored.frames) this.push(frame, items)
    this.seek(stored.index)
  }

  static restore(records, index, validateItems, validateFrame) {
    const items = validateItems(records.flatMap((record) => record.items))
    const history = new History(null, { frames: [], index: -1 })
    let previous
    for (const record of records) {
      previous = expand(record.frame, previous)
      history.push(validateFrame(previous, items), items)
    }
    history.seek(index)
    return history
  }

  push(frame, items) {
    const added = []
    for (const layer of frame.layers)
      for (const ref of layer.items) {
        if (this.items.has(ref)) continue
        const item = items.get(ref)
        this.items.set(ref, item)
        added.push([ref, item])
      }
    const record = { frame: pack(frame, this.frame, ++this.index), items: added }
    for (const cut of this.records.splice(this.index, Infinity, record))
      for (const [ref] of cut.items) this.items.delete(ref)
    this.frame = frame
  }

  read(n) {
    if (n === this.index) return this.frame
    let frame
    for (let i = n ? 2 ** Math.floor(Math.log2(n)) : 0; i <= n; i++)
      frame = expand(this.records[i].frame, frame)
    return frame
  }

  seek(n) {
    if (n < 0) return
    this.frame = this.read(n)
    this.index = n
    this.last.clear()
    for (const layer of this.frame.layers)
      for (const ref of layer.items) this.last.set(this.items.get(ref).id, ref)
  }

  add(doc) {
    const next = new Map(),
      changed = new Map()
    const frame = frameRecord(doc, (item) => {
      const prev = this.last.get(item.id)
      const r = prev && sameItem(item, this.items.get(prev)) ? prev : crypto.randomUUID()
      if (r !== prev) changed.set(r, itemRecord(item))
      next.set(item.id, r)
      return r
    })
    if (!changed.size && JSON.stringify(frame) === JSON.stringify(this.frame)) return false
    this.push(frame, changed)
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
    const history = new History(null, { frames: [], index: -1 })
    history.records = this.records
    history.items = new Map(this.items)
    history.seek(this.index)
    history.update(fields)
    return history
  }
  get frames() {
    let previous
    return this.records.map(({ frame }) => {
      previous = expand(frame, previous)
      return frameRecord(previous, (ref) => ref)
    })
  }
  snapshot() {
    return { version: 1, frames: this.frames, items: [...this.items], index: this.index }
  }
  current() {
    const docId = this.frame.docId
    if (this.records.every(({ frame }) => frame.docId === docId)) return this.copy({})
    const frames = this.frames
    const matching = frames.filter((f) => f.docId === docId)
    return this.subset(matching, matching.indexOf(frames[this.index]))
  }
  subset(frames, index) {
    return new History(null, { frames, index, items: this.items })
  }
}
