import { frameRecord, itemRecord, sameItem } from './records.js'

// Store each changed item once. Frames keep document and layer settings and references.
const clone = structuredClone
export class History {
  constructor(doc, stored) {
    this.frames = stored?.frames || []
    this.items = new Map(stored?.items)
    this.index = stored?.index ?? -1
    this.last = new Map()
    this.rebuild()
    if (!this.frames.length) this.add(doc)
  }
  rebuild() {
    this.last.clear()
    for (const l of this.frames[this.index]?.layers || [])
      for (const r of l.items) this.last.set(this.items.get(r).id, r)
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
    const current = this.frames[this.index]
    if (current && JSON.stringify(frame) === JSON.stringify(current)) return false
    const cut = this.frames.splice(++this.index, Infinity, frame)
    for (const [r, item] of changed) this.items.set(r, item)
    this.last = next
    if (cut.length) {
      const used = new Set(this.frames.flatMap((f) => f.layers.flatMap((l) => l.items)))
      for (const r of this.items.keys()) if (!used.has(r)) this.items.delete(r)
    }
    return true
  }
  get(n = this.index) {
    const f = this.frames[n]
    return clone({
      ...f,
      layers: f.layers.map((l) => ({ ...l, items: l.items.map((r) => this.items.get(r)) })),
    })
  }
  step(dir) {
    if (!this.frames[this.index + dir]) return
    this.index += dir
    this.rebuild()
    return this.get()
  }
  snapshot() {
    return { version: 1, frames: this.frames, items: [...this.items], index: this.index }
  }
  current() {
    const docId = this.frames[this.index].docId
    const frames = this.frames.filter((f) => f.docId === docId)
    return this.subset(frames, frames.indexOf(this.frames[this.index]))
  }
  subset(frames, index) {
    const refs = new Set(frames.flatMap((f) => f.layers.flatMap((l) => l.items)))
    return new History(null, { frames, index, items: Array.from(refs, (r) => [r, this.items.get(r)]) })
  }
}
