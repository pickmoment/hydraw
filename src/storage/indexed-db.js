import { Drawings } from './drawings.js'
import { restoreHistory } from './project.js'
import { validSize } from '../shared/dimensions.js'

let db
async function connect() {
  if (!db) {
    const req = indexedDB.open('hydraw-studio', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('local')
    db = await request(req)
    db.onclose = db.onversionchange = () => {
      db?.close()
      db = undefined
    }
  }
  return db
}

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

// Only await IDB requests inside work. Reject synchronous serialization
// failures as well as late quota failures, and never acknowledge before commit.
async function transaction(work, mode = 'readwrite') {
  const tx = (await connect()).transaction('local', mode)
  return new Promise((resolve, reject) => {
    let result
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(tx.error)
    work(tx.objectStore('local')).then(
      (value) => {
        result = value
      },
      (error) => {
        try {
          tx.abort()
        } catch {}
        reject(error)
      },
    )
  })
}

const range = (...prefix) => IDBKeyRange.bound(prefix, [...prefix, []])

async function directory(store) {
  const [workspace, keys, heads] = await Promise.all([
    request(store.get('workspace')),
    request(store.getAllKeys(range('drawing'))),
    request(store.getAll(range('drawing'))),
  ])
  const headers = new Map(keys.map(([, id], i) => [id, heads[i]]))
  const order = Array.isArray(workspace?.order) ? workspace.order : []
  const ids = new Set([...order.filter((id) => headers.has(id)), ...headers.keys()])
  return { workspace, headers, ids }
}

export function localLibrary(doc) {
  return {
    drawings: new Drawings(doc),
    saved: new Map(),
    committed: new WeakSet(),
    damaged: [],
  }
}

function discardPlaceholder(drawings, id) {
  drawings.histories.delete(id)
  drawings.trail = drawings.trail.filter((entry) => entry !== id)
}

function loadDrawing(library, id, head, records) {
  let history
  try {
    if (!head?.revision || head.length !== records.length) throw Error('저장된 그림을 열 수 없어요.')
    history = restoreHistory(records, head.index, id)
  } catch {
    discardPlaceholder(library.drawings, id)
    library.damaged.push({ id, head, records })
    return
  }
  if (typeof head.renamed === 'string') history.rename(head.renamed)
  history.modified = Number.isFinite(head.modified) ? head.modified : 0
  library.drawings.histories.set(id, history)
  library.saved.set(id, head)
  for (const record of history.records) library.committed.add(record)
  return history
}

// The user chose a drawing from the directory shown in this tab. Refuse a
// newer revision even for previews: loading it would also authorize deleting
// another tab's unseen edits. Check and read under the same IDB lock.
export async function loadHistory(library, id) {
  const { drawings } = library
  const entry = drawings.histories.get(id)
  const { head, records } = await transaction(async (store) => {
    const head = await request(store.get(['drawing', id]))
    if (head?.revision !== entry.revision) return { head }
    const records = await request(store.getAll(range('frame', id)))
    return { head, records }
  }, 'readonly')
  if (!records) {
    if (!head) discardPlaceholder(drawings, id)
    return 'stale'
  }
  if (!loadDrawing(library, id, head, records)) return 'damaged'
}

const knownDamage = (workspace) => (Array.isArray(workspace?.damaged) ? workspace.damaged : [])
const metadata = (frame) => frame && typeof frame.name === 'string' && validSize(frame)

async function restoreDirectory(store, library, { workspace, headers, ids }) {
  const { drawings } = library
  // Reserve insertion order before any asynchronous reads finish.
  for (const id of ids) drawings.histories.set(id, null)
  const read = async (id) =>
    loadDrawing(library, id, headers.get(id), await request(store.getAll(range('frame', id))))
  for (const id of [workspace?.active, ...ids]) {
    if (!drawings.histories.has(id)) continue
    drawings.history = await read(id)
    if (drawings.history) break
  }
  const damaged = new Set(knownDamage(workspace))
  await Promise.all(
    Array.from(drawings.histories, async ([id, history]) => {
      if (history) return
      const head = headers.get(id)
      // Keep recovery downloads available after switching to a healthy drawing.
      if (damaged.has(id) || !head?.revision || !Number.isInteger(head.index)) return read(id)
      // Older directories lack the summary. Only the current frame is needed.
      const source = metadata(head) ? head : (await request(store.get(['frame', id, head.index])))?.frame
      if (!metadata(source) || typeof id !== 'string' || !id.isWellFormed()) return read(id)
      const name = typeof head.renamed === 'string' ? head.renamed : source.name
      drawings.histories.set(id, {
        frame: { docId: id, name, width: source.width, height: source.height },
        modified: Number.isFinite(head.modified) ? head.modified : 0,
        revision: head.revision,
      })
    }),
  )
  const trail = Array.isArray(workspace?.trail) ? workspace.trail : []
  drawings.trail = [...new Set(trail.filter((id) => drawings.histories.has(id)))]
  if (drawings.history && !drawings.trail.includes(drawings.id())) drawings.trail = [drawings.id()]
}

export async function restore(doc) {
  const library = localLibrary(null)
  const { drawings } = library
  let ready = false
  try {
    const result = await transaction(async (store) => {
      const disk = await directory(store)
      await restoreDirectory(store, library, disk)
      if (drawings.history) return
      drawings.create(doc)
      ready = true
      return write(store, library, disk)
    })
    if (result) acknowledge(library, result)
  } catch (error) {
    if (!ready) throw error
    library.failed = true
  }
  return library
}

function write(store, library, { workspace, headers, ids }) {
  const { drawings, saved, committed } = library
  const updates = new Map()
  const removed = []
  const pending = []
  let conflict
  for (const [id, head] of saved) {
    if (drawings.histories.has(id)) continue
    removed.push(id)
    if (headers.get(id)?.revision !== head.revision) {
      if (headers.has(id)) conflict = 'stale'
      continue
    }
    store.delete(['drawing', id])
    store.delete(range('frame', id))
    ids.delete(id)
  }
  for (const [id, history] of [...drawings.histories]) {
    // Only validated histories enter saved/committed or participate in writes.
    if (!drawings.isLoaded(id)) continue
    const prior = saved.get(id)
    const { records, index, modified, renamed } = history
    let first = records.length
    while (first && !committed.has(records[first - 1])) first--
    if (first === records.length && prior?.index === index && prior.renamed === renamed) {
      if (id === drawings.id() && headers.get(id)?.revision !== prior.revision) conflict ??= 'stale'
      continue
    }
    // Compare-and-write under the same IDB lock. Save the stale tab as a
    // separate drawing even when the other tab deleted its original.
    let target = id
    if (prior ? headers.get(id)?.revision !== prior.revision : headers.has(id)) {
      target = drawings.fork(id)
      removed.push(id)
      first = 0
      conflict = 'copy'
    } else if (prior && prior.length > records.length) {
      store.delete(IDBKeyRange.bound(['frame', id, records.length], ['frame', id, []]))
    }
    const { name, width, height } = history.frame
    const head = {
      revision: crypto.randomUUID(),
      length: records.length,
      index,
      modified,
      renamed,
      name,
      width,
      height,
    }
    store.put(head, ['drawing', target])
    for (let i = first; i < records.length; i++) {
      const record = history.records[i]
      store.put(record, ['frame', target, i])
      pending.push(record)
    }
    updates.set(target, head)
    ids.add(target)
  }
  const active = ids.has(drawings.id()) ? drawings.id() : workspace?.active
  const damaged = new Set(knownDamage(workspace))
  for (const { id } of library.damaged) damaged.add(id)
  store.put(
    {
      active,
      order: [...ids],
      trail: drawings.trail,
      damaged: [...damaged].filter((id) => ids.has(id)),
    },
    'workspace',
  )
  return { updates, removed, pending, conflict }
}

function acknowledge(library, { updates, removed, pending }) {
  // Keep any histories loaded while this save was pending.
  for (const id of removed) library.saved.delete(id)
  for (const [id, head] of updates) library.saved.set(id, head)
  for (const record of pending) library.committed.add(record)
}

export async function save(library) {
  const result = await transaction(async (store) => write(store, library, await directory(store)))
  acknowledge(library, result)
  return result.conflict
}
