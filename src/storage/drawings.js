import { History } from './history.js'
import { openProject } from './project.js'

function splitLegacyHistory(history) {
  if (history.records.every(({ frame }) => frame.docId === history.frame.docId)) {
    if (!history.frame.docId?.isWellFormed()) history.update({ docId: crypto.randomUUID() })
    return { histories: [history], active: history }
  }
  const groups = new Map()
  history.frames.forEach((frame, i) => {
    if (!groups.has(frame.docId)) groups.set(frame.docId, { frames: [], index: 0 })
    const group = groups.get(frame.docId)
    if (i <= history.index) group.index = group.frames.length
    group.frames.push(frame)
  })
  const histories = new Map(
    Array.from(groups, ([id, { frames, index }]) => {
      const docId = id?.isWellFormed() ? id : crypto.randomUUID()
      return [
        id,
        history.subset(
          frames.map((frame) => ({ ...frame, docId })),
          index,
        ),
      ]
    }),
  )
  return {
    histories: [...histories.values()],
    active: histories.get(history.frame.docId),
  }
}

export class Drawings {
  constructor(doc, stored, recover = false) {
    this.histories = new Map()
    this.trail = []
    this.damaged = false
    if (stored === undefined) {
      if (doc) this.create(doc)
      return
    }
    const invalid = () => {
      if (!recover) throw Error('그림 목록을 열 수 없어요.')
      this.damaged = true
    }
    const library = stored?.library
    if (library && !Array.isArray(library.drawings)) invalid()
    const entries = Array.isArray(library?.drawings) ? library.drawings : []
    for (const data of [stored, ...entries]) {
      try {
        const { histories, active } = splitLegacyHistory(openProject(data))
        if (library && histories.length !== 1) invalid()
        for (const history of histories) {
          if (this.histories.has(this.id(history))) {
            invalid()
            history.update({ docId: crypto.randomUUID() })
          }
          history.modified = Date.now()
          this.histories.set(this.id(history), history)
        }
        this.history ??= active
      } catch (error) {
        if (!recover) throw error
        invalid()
      }
    }
    if (!this.history) {
      if (doc) this.create(doc)
      return
    }
    this.trail = [...this.histories.keys()]
    if (!library) return
    const { order, trail } = library
    const validIds = (ids) =>
      Array.isArray(ids) && new Set(ids).size === ids.length && ids.every((id) => this.histories.has(id))
    if (validIds(order) && order.length === this.histories.size)
      this.histories = new Map(order.map((id) => [id, this.histories.get(id)]))
    else invalid()
    if (validIds(trail) && trail.includes(this.id())) this.trail = [...trail]
    else {
      invalid()
      this.trail = [this.id()]
    }
  }
  id(history = this.history) {
    return history?.frame.docId
  }
  list() {
    return Array.from(this.histories, ([id, history]) => {
      const { name, width, height } = history.frame
      return { id, name, width, height, modified: history.modified }
    }).reverse()
  }
  get(id) {
    return this.histories.get(id)?.get()
  }
  open(id) {
    const history = this.histories.get(id)
    if (!history || history === this.history) return
    this.history = history
    this.trail = [id]
    return history.get()
  }
  truncateTrail() {
    this.trail.splice(this.trail.indexOf(this.id()) + 1)
  }
  create(doc) {
    return this.append(new History(doc))
  }
  import(history) {
    const drawing = history.current()
    drawing.update({ docId: crypto.randomUUID() })
    return this.append(drawing)
  }
  duplicate(id, name) {
    const history = this.histories.get(id)
    if (!history) return
    return this.append(
      history.copy({ docId: crypto.randomUUID(), name: name ?? history.frame.name + ' 복사본' }),
    )
  }
  importBackup(data) {
    if (!data?.library) throw Error('그림 목록 파일을 확인해 주세요.')
    const drawings = new Drawings(null, data)
    const ids = new Map()
    this.truncateTrail()
    for (const [id, history] of drawings.histories) {
      const docId = crypto.randomUUID()
      ids.set(id, docId)
      history.update({ docId })
      history.modified = Date.now()
      this.histories.set(docId, history)
    }
    this.trail.push(...drawings.trail.map((id) => ids.get(id)))
    this.history = drawings.history
    return this.history.get()
  }
  fork(id) {
    const history = this.histories.get(id)
    const docId = crypto.randomUUID()
    history.update({ docId })
    this.histories.delete(id)
    this.histories.set(docId, history)
    this.trail = this.trail.map((entry) => (entry === id ? docId : entry))
    return docId
  }
  append(history) {
    this.truncateTrail()
    this.history = history
    history.modified = Date.now()
    const id = this.id()
    this.histories.set(id, history)
    this.trail.push(id)
    return history.get()
  }
  add(doc) {
    // A concurrent save can fork this drawing while an edit is in progress.
    doc.docId = this.id()
    if (!this.history.add(doc)) return false
    this.history.modified = Date.now()
    this.truncateTrail()
    return true
  }
  neighbor(dir) {
    return this.trail[this.trail.indexOf(this.id()) + dir]
  }
  stepDestination(dir) {
    if (this.history.records[this.history.index + dir]) return
    return this.histories.get(this.neighbor(dir))?.frame.name
  }
  canStep(dir) {
    return !!(this.history.records[this.history.index + dir] || this.neighbor(dir))
  }
  step(dir) {
    if (this.history.records[this.history.index + dir]) {
      this.history.modified = Date.now()
      return this.history.step(dir)
    }
    const id = this.neighbor(dir)
    if (id === undefined) return
    this.history = this.histories.get(id)
    return this.history.get()
  }
  rename(id, name) {
    const history = this.histories.get(id)
    if (!history || history.frame.name === name) return false
    history.rename(name)
    history.modified = Date.now()
    return true
  }
  remove(id) {
    const active = id === this.id()
    this.histories.delete(id)
    this.trail = this.trail.filter((entry) => entry !== id)
    if (!active) return
    const next = Array.from(this.histories.keys()).at(-1)
    if (next !== undefined) return this.open(next)
  }
  snapshot() {
    return {
      ...this.history.snapshot(),
      library: {
        order: [...this.histories.keys()],
        trail: [...this.trail],
        drawings: [...this.histories.values()]
          .filter((history) => history !== this.history)
          .map((history) => history.snapshot()),
      },
    }
  }
}
