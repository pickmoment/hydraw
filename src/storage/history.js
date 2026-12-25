import { frameRecord, itemRecord, sameFrame, sameItem } from './records.js'

export const projectVersion = 2

// Each step owns the revisions first used here. Layers store only the middle
// splice between equal prefixes and suffixes. Checkpoints at powers of two
// keep the total number of references linear for a growing list of strokes.
export const checkpoint = (index) => !(index & (index - 1))

function pack(frame, previous, index) {
  if (checkpoint(index)) return frame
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
export function expand(frame, previous) {
  const layers = frame.layers.map(({ patch, ...layer }, i) => {
    if (patch === undefined) return { ...layer, items: layer.items.slice() }
    const [start, count] = patch
    let items = previous.layers[i].items
    if (layer.items.length < 10000) items.splice(start, count, ...layer.items)
    else items = items.slice(0, start).concat(layer.items, items.slice(start + count))
    return { ...layer, items }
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
      const r = prev && sameItem(item, this.items.get(prev)) ? prev : crypto.randomUUID()
      if (r !== prev) changed.push([r, itemRecord(item)])
      next.set(item.id, r)
      return r
    })
    if (!changed.length && sameFrame(frame, this.frame)) return false
    const record = { frame: pack(frame, this.frame, ++this.index), items: changed }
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
