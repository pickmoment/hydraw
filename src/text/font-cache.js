// Keep user imports separate from the replaceable web-font cache and from
// the drawing history. Loading the catalog reads names, never the binaries.
let connection
function connect() {
  return (connection ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('hydraw-fonts', 1)
    req.onupgradeneeded = () => {
      for (const name of ['names', 'files', 'web']) req.result.createObjectStore(name)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  }))
}

export async function read(store, key) {
  const db = await connect()
  return new Promise((resolve, reject) => {
    const table = db.transaction(store).objectStore(store)
    const req = key == null ? table.getAll() : table.get(key)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function write(records) {
  const db = await connect()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      records.map(([name]) => name),
      'readwrite',
    )
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    for (const [name, key, data] of records) tx.objectStore(name).put(data, key)
  })
}
