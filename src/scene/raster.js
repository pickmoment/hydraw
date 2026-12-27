// Keep decoded pixels outside project records. Item copies in playback,
// thumbnails and undo may share an image without retaining closed drawings.
const decoded = new WeakMap()
const relief = new WeakMap()
export function reliefImage(item) {
  if (!relief.has(item)) relief.set(item, rasterImage({ raster: item.relief }))
  return relief.get(item)
}
// Painting already has decoded pixels. Reuse them on the first frame so
// committing a stroke never flashes a blank canvas while PNGs decode.
export function useRasterCanvas(item, image) {
  decoded.set(item, { image, ready: true })
}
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
    if (item.relief) {
      const height = reliefImage(item)
      if (!height.ready && !height.failed) waiting.push(height.pending)
    }
    const entry = rasterImage(item)
    if (!entry.ready && !entry.failed) waiting.push(entry.pending)
  }
  return waiting
}
