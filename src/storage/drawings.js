import { History, projectVersion } from './history.js'
import { openProject } from './project.js'

export class Drawings {
  constructor(doc) {
    this.histories = new Map()
    this.trail = []
    if (doc) this.create(doc)
  }
  id() {
    return this.history?.frame.docId
  }
  // Unopened drawings have only the metadata used by the list and undo labels.
  isLoaded(id) {
    return this.histories.get(id) instanceof History
  }
  list() {
    return Array.from(this.histories, ([id, history]) => {
      const { name, width, height } = history.frame
      return { id, name, width, height, modified: history.modified }
    }).reverse()
  }
  get(id) {
    if (this.isLoaded(id)) return this.histories.get(id).get()
  }
  open(id) {
    const history = this.histories.get(id)
    if (!this.isLoaded(id) || history === this.history) return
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
    return this.append(history.copy({ docId: crypto.randomUUID() }))
  }
  duplicate(id, name) {
    const history = this.histories.get(id)
    if (!this.isLoaded(id)) return
    return this.append(
      history.copy({ docId: crypto.randomUUID(), name: name ?? history.frame.name + ' 복사본' }),
    )
  }
  importBackup({ version, drawings, active, trail }) {
    if (version !== projectVersion || !Array.isArray(drawings) || !Array.isArray(trail))
      throw Error('그림 목록 파일을 확인해 주세요.')
    // Validate the entire backup before changing the current undo trail.
    const ids = new Map()
    const copies = new Map()
    for (const data of drawings) {
      const history = openProject(data)
      const id = history.frame.docId
      if (ids.has(id)) throw Error('중복된 그림이에요.')
      const docId = crypto.randomUUID()
      ids.set(id, docId)
      history.update({ docId })
      history.modified = Date.now()
      copies.set(docId, history)
    }
    if (
      !trail.includes(active) ||
      new Set(trail).size !== trail.length ||
      !trail.every((id) => ids.has(id))
    )
      throw Error('그림 목록 파일을 확인해 주세요.')
    this.truncateTrail()
    for (const [id, history] of copies) this.histories.set(id, history)
    for (const id of trail) this.trail.push(ids.get(id))
    this.history = copies.get(ids.get(active))
    return this.history.get()
  }
  fork(id) {
    if (!this.isLoaded(id)) throw Error('그림을 먼저 열어 주세요.')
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
  add(doc, layerChange) {
    // A concurrent save can fork this drawing while an edit is in progress.
    doc.docId = this.id()
    if (!this.history.add(doc, layerChange)) return false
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
    if (!this.isLoaded(id)) return
    this.history = this.histories.get(id)
    return this.history.get()
  }
  rename(id, name) {
    const history = this.histories.get(id)
    if (!this.isLoaded(id) || history.frame.name === name) return false
    history.rename(name)
    history.modified = Date.now()
    return true
  }
  remove(id) {
    if (!this.isLoaded(id)) return
    const active = id === this.id()
    const next = active ? this.list().find((entry) => entry.id !== id) : undefined
    if (next && !this.isLoaded(next.id)) throw Error('다음 그림을 먼저 열어 주세요.')
    this.histories.delete(id)
    this.trail = this.trail.filter((entry) => entry !== id)
    if (next) return this.open(next.id)
  }
  snapshot() {
    return {
      version: projectVersion,
      active: this.id(),
      trail: [...this.trail],
      drawings: Array.from(this.histories, ([id, history]) => {
        if (!this.isLoaded(id)) throw Error('그림 목록을 모두 불러온 뒤 백업해 주세요.')
        return history.snapshot()
      }),
    }
  }
}
