import { Drawings } from './drawings.js'
import { restoreHistory } from './project.js'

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
async function transaction(work) {
  const tx = (await connect()).transaction('local', 'readwrite')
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

function loadDrawing(library, id, head, records) {
  if (!head?.revision || head.length !== records.length) throw Error('저장된 그림을 열 수 없어요.')
  const history = restoreHistory(records, head.index, id)
  if (typeof head.renamed === 'string') history.rename(head.renamed)
  history.modified = Number.isFinite(head.modified) ? head.modified : 0
  library.drawings.histories.set(id, history)
  library.saved.set(id, head)
  for (const record of history.records) library.committed.add(record)
}

export async function restore(doc) {
  const library = localLibrary(null)
  const { drawings } = library
  let ready = false
  try {
    const result = await transaction(async (store) => {
      const disk = await directory(store)
      const { workspace, headers, ids } = disk
      const logs = await Promise.all([...ids].map((id) => request(store.getAll(range('frame', id)))))
      let i = 0
      for (const id of ids) {
        const records = logs[i++]
        try {
          loadDrawing(library, id, headers.get(id), records)
        } catch {
          library.damaged.push({ id, head: headers.get(id), records })
        }
      }
      drawings.history =
        drawings.histories.get(workspace?.active) ?? drawings.histories.values().next().value
      const trail = Array.isArray(workspace?.trail) ? workspace.trail : []
      drawings.trail = [...new Set(trail.filter((id) => drawings.histories.has(id)))]
      if (drawings.history && !drawings.trail.includes(drawings.id())) drawings.trail = [drawings.id()]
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
  const next = new Map()
  const pending = []
  let conflict
  for (const [id, head] of saved) {
    if (drawings.histories.has(id)) continue
    if (headers.get(id)?.revision !== head.revision) {
      if (headers.has(id)) conflict = 'stale'
      continue
    }
    store.delete(['drawing', id])
    store.delete(range('frame', id))
    ids.delete(id)
  }
  for (const [id, history] of [...drawings.histories]) {
    const prior = saved.get(id)
    const { records, index, modified, renamed } = history
    let first = records.length
    while (first && !committed.has(records[first - 1])) first--
    if (first === records.length && prior?.index === index && prior.renamed === renamed) {
      if (id === drawings.id() && headers.get(id)?.revision !== prior.revision) conflict ??= 'stale'
      next.set(id, prior)
      continue
    }
    // Compare-and-write under the same IDB lock. Save the stale tab as a
    // separate drawing even when the other tab deleted its original.
    let target = id
    if (prior ? headers.get(id)?.revision !== prior.revision : headers.has(id)) {
      target = drawings.fork(id)
      first = 0
      conflict = 'copy'
    } else if (prior && prior.length > records.length) {
      store.delete(IDBKeyRange.bound(['frame', id, records.length], ['frame', id, []]))
    }
    const head = { revision: crypto.randomUUID(), length: records.length, index, modified, renamed }
    store.put(head, ['drawing', target])
    for (let i = first; i < records.length; i++) {
      const record = history.records[i]
      store.put(record, ['frame', target, i])
      pending.push(record)
    }
    next.set(target, head)
    ids.add(target)
  }
  const active = ids.has(drawings.id()) ? drawings.id() : workspace?.active
  store.put({ active, order: [...ids], trail: drawings.trail }, 'workspace')
  return { next, pending, conflict }
}

function acknowledge(library, { next, pending }) {
  library.saved = next
  for (const record of pending) library.committed.add(record)
}

export async function save(library) {
  const result = await transaction(async (store) => write(store, library, await directory(store)))
  acknowledge(library, result)
  return result.conflict
}
