// Keep decoded pixels outside project records. Item copies in playback,
// thumbnails and undo may share an image without retaining closed drawings.
const decoded = new WeakMap()
const sources = new Map()
const release = new FinalizationRegistry((source) => {
  if (!sources.get(source)?.deref()) sources.delete(source)
})

export function rasterImage(item) {
  let entry = decoded.get(item)
  if (entry) return entry
  entry = sources.get(item.raster)?.deref()
  if (!entry) {
    const image = new Image()
    image.src = item.raster
    entry = { image, ready: false }
    entry.pending = image
      .decode()
      .then(() => {
        entry.ready = true
      })
      .catch(() => {
        entry.failed = true
      })
    sources.set(item.raster, new WeakRef(entry))
    release.register(entry, item.raster)
  }
  decoded.set(item, entry)
  return entry
}

export function pendingImages(items) {
  const waiting = []
  for (const item of items) {
    if (!item.raster) continue
    const entry = rasterImage(item)
    if (!entry.ready && !entry.failed) waiting.push(entry.pending)
  }
  return waiting
}
