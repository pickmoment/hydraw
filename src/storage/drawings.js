import { History } from './history.js'
import { openProject } from './project.js'

function splitLegacyHistory(history) {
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
    active: histories.get(history.frames[history.index].docId),
  }
}

export class Drawings {
  constructor(doc, stored) {
    const history = stored ? openProject(stored) : new History(doc)
    if (!stored?.library) {
      const { histories, active } = splitLegacyHistory(history)
      this.histories = new Map(histories.map((entry) => [this.id(entry), entry]))
      this.history = active
      this.trail = [...this.histories.keys()]
      return
    }
    this.history = history
    this.histories = new Map([[this.id(history), history]])
    for (const data of stored.library.drawings) {
      const entry = openProject(data)
      const id = this.id(entry)
      if (this.histories.has(id)) throw Error('중복된 그림입니다.')
      this.histories.set(id, entry)
    }
    // Keep the list order even when another drawing was active on reload.
    const { order, trail } = stored.library
    const validIds = (ids) =>
      Array.isArray(ids) && new Set(ids).size === ids.length && ids.every((id) => this.histories.has(id))
    if (
      !validIds(order) ||
      order.length !== this.histories.size ||
      !validIds(trail) ||
      !trail.includes(this.id())
    )
      throw Error('그림 목록을 열 수 없어요.')
    this.histories = new Map(order.map((id) => [id, this.histories.get(id)]))
    this.trail = trail
  }
  id(history = this.history) {
    return history.frames[history.index].docId
  }
  list() {
    return Array.from(this.histories, ([id, history]) => {
      const { name, width, height } = history.frames[history.index]
      return { id, name, width, height }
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
    const docId = crypto.randomUUID()
    drawing.frames = drawing.frames.map((frame) => ({ ...frame, docId }))
    return this.append(drawing)
  }
  append(history) {
    this.truncateTrail()
    this.history = history
    const id = this.id()
    this.histories.set(id, history)
    this.trail.push(id)
    return history.get()
  }
  add(doc) {
    if (!this.history.add(doc)) return false
    this.truncateTrail()
    return true
  }
  neighbor(dir) {
    return this.trail[this.trail.indexOf(this.id()) + dir]
  }
  canStep(dir) {
    return !!(this.history.frames[this.history.index + dir] || this.neighbor(dir))
  }
  step(dir) {
    if (this.history.frames[this.history.index + dir]) return this.history.step(dir)
    const id = this.neighbor(dir)
    if (id === undefined) return
    this.history = this.histories.get(id)
    return this.history.get()
  }
  rename(id, name) {
    const history = this.histories.get(id)
    if (!history || history.frames[history.index].name === name) return false
    for (const frame of history.frames) frame.name = name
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
        trail: this.trail,
        drawings: [...this.histories.values()]
          .filter((history) => history !== this.history)
          .map((history) => history.snapshot()),
      },
    }
  }
}
