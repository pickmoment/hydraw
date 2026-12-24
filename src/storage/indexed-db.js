import { Drawings } from './drawings.js'
import { History } from './history.js'
import { validateFrame, validateItems } from './project.js'

// Array keys let the v1 store hold drawing headers, independent edit logs and
// untouched backups of the old 'session' key without a blocking DB upgrade.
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
  if (
    !id ||
    !id.isWellFormed() ||
    !head?.revision ||
    head.length !== records.length ||
    !Number.isInteger(head.index) ||
    head.index < 0 ||
    head.index >= records.length ||
    records.some((record) => record.frame.docId !== id || !Array.isArray(record.items))
  )
    throw Error('저장된 그림을 열 수 없어요.')
  const history = History.restore(records, head.index, validateItems, validateFrame)
  if (typeof head.renamed === 'string') history.rename(head.renamed)
  history.modified = Number.isFinite(head.modified) ? head.modified : 0
  library.drawings.histories.set(id, history)
  library.saved.set(id, head)
  for (const record of history.records) library.committed.add(record)
}

function loadLegacy(library, data, workspace) {
  const legacy = new Drawings(null, data, true)
  library.legacy = data
  library.brokenLegacy = legacy.damaged
  if (!legacy.history) return
  const { drawings } = library
  if (workspace?.starter) drawings.remove(workspace.starter)
  for (const [id, history] of [...legacy.histories]) {
    if (drawings.histories.has(id)) legacy.fork(id)
    drawings.histories.set(legacy.id(history), history)
  }
  drawings.history = legacy.history
  drawings.trail = legacy.trail
}

export async function restore(doc) {
  const library = localLibrary(null)
  const { drawings } = library
  let ready = false
  try {
    const result = await transaction(async (store) => {
      const disk = await directory(store)
      const { workspace, headers, ids } = disk
      const legacy = await request(store.get('session'))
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
      library.recoveryKey = workspace?.recoveryKey
      if (legacy !== undefined) loadLegacy(library, legacy, workspace)
      const starter = !drawings.history
      if (starter) drawings.create(doc)
      ready = true
      if (starter || legacy !== undefined) return write(store, library, disk, starter)
    })
    if (result) acknowledge(library, result)
  } catch (error) {
    if (!ready) throw error
    // Migration ran in the same transaction as the backup. A quota failure
    // leaves the source intact and the recovered drawings available for export.
    library.failed = true
  }
  return library
}

function write(store, library, { workspace, headers, ids }, starter = false) {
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
  let recoveryKey = workspace?.recoveryKey
  if (library.legacy !== undefined) {
    const key = ['legacy', crypto.randomUUID()]
    store.put(library.legacy, key)
    store.delete('session')
    if (library.brokenLegacy) recoveryKey = key
  }
  const active = ids.has(drawings.id()) ? drawings.id() : workspace?.active
  store.put(
    {
      active,
      order: [...ids],
      trail: drawings.trail,
      starter: starter ? active : undefined,
      recoveryKey,
    },
    'workspace',
  )
  return { next, pending, conflict, recoveryKey }
}

function acknowledge(library, { next, pending, recoveryKey }) {
  library.saved = next
  for (const record of pending) library.committed.add(record)
  library.legacy = undefined
  library.recoveryKey = recoveryKey
}

export async function save(library) {
  const result = await transaction(async (store) => write(store, library, await directory(store)))
  acknowledge(library, result)
  return result.conflict
}

export async function recoveryBackup(library) {
  const legacy = library.recoveryKey
    ? await transaction((store) => request(store.get(library.recoveryKey)))
    : library.legacy
  return library.damaged.length ? { legacy, drawings: library.damaged } : legacy
}
