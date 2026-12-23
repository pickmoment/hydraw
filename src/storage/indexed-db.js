let db
async function connect() {
  if (!db)
    db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('hydraw-studio', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('local')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  return db
}
export async function restore() {
  const store = (await connect()).transaction('local').objectStore('local')
  return new Promise((resolve, reject) => {
    const req = store.get('session')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
export async function save(drawings) {
  const tx = (await connect()).transaction('local', 'readwrite')
  tx.objectStore('local').put(drawings.snapshot(), 'session')
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}
