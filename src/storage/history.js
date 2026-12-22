// Store changed geometry once. Frames keep only layer settings and references.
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
      for (const r of l.items) {
        const i = this.items.get(r)
        this.last.set(i.id, { r, val: JSON.stringify(i) })
      }
  }
  add(doc) {
    const frame = {
      ...doc,
      layers: doc.layers.map((l) => ({
        ...l,
        items: l.items.map((i) => {
          const prev = this.last.get(i.id),
            val = JSON.stringify(i)
          if (prev?.val === val) return prev.r
          const r = crypto.randomUUID()
          this.items.set(r, clone(i))
          this.last.set(i.id, { r, val })
          return r
        }),
      })),
    }
    const current = this.frames[this.index]
    if (current && JSON.stringify(frame) === JSON.stringify(current)) return false
    const cut = this.frames.splice(++this.index, Infinity, clone(frame))
    if (cut.length) {
      const used = new Set(this.frames.flatMap((f) => f.layers.flatMap((l) => l.items)))
      for (const r of this.items.keys()) if (!used.has(r)) this.items.delete(r)
      this.rebuild()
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
    const refs = new Set(frames.flatMap((f) => f.layers.flatMap((l) => l.items)))
    const index = frames.indexOf(this.frames[this.index])
    return new History(null, { frames, index, items: Array.from(refs, (r) => [r, this.items.get(r)]) })
  }
}
