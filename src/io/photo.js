import { id, layer } from '../scene/model.js'
import { placement, maxSide } from '../shared/dimensions.js'
import { rasterImage } from '../scene/raster.js'

export async function photoLayer(file, doc, workOnly = false) {
  const source = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height))
  const width = Math.max(1, Math.round(source.width * scale))
  const height = Math.max(1, Math.round(source.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  try {
    canvas.getContext('2d').drawImage(source, 0, 0, width, height)
  } finally {
    source.close()
  }
  const fit = placement({ width, height }, doc)
  const item = {
    id: id(),
    d: `M0 0H${width}V${height}H0Z`,
    fill: '#ffffff',
    m: [fit.scale, 0, 0, fit.scale, fit.x, fit.y],
    raster: canvas.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.94),
    rasterWidth: width,
    rasterHeight: height,
    ...(workOnly && { workOnly }),
  }
  const entry = rasterImage(item)
  await entry.pending
  if (!entry.ready) throw Error('사진을 읽을 수 없어요.')
  return { ...layer('사진 밑그림', 'reference', [item]), locked: true }
}
