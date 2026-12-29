import { GIFEncoder, applyPalette, quantize } from 'gifenc/dist/gifenc.esm.js'
import { imageZip } from '../comic/publish-output.js'
import { encodeMovie, webmType } from '../movie/encoding.js'
import { painter } from '../movie/painter.js'
import { pendingImages } from '../scene/raster.js'
import { render } from '../scene/render.js'

export function gifSequence(fps, loop) {
  const gif = GIFEncoder()
  let count = 0
  // GIF stores hundredths of a second. Round boundaries to avoid cumulative drift.
  const time = (index) => Math.round((index * 100) / fps)
  return {
    add({ data, width, height }) {
      const palette = quantize(data, 256)
      gif.writeFrame(applyPalette(data, palette), width, height, {
        palette,
        delay: (time(count + 1) - time(count)) * 10,
        repeat: loop ? 0 : -1,
      })
      count++
    },
    finish() {
      gif.finish()
      return new Blob([gif.bytesView()], { type: 'image/gif' })
    },
  }
}

const yieldToUI = () => new Promise((resolve) => setTimeout(resolve, 0))

export async function exportAnimation({
  frameAt,
  count,
  fps,
  loop,
  format,
  edge,
  transparent,
  audio,
  signal,
  progress,
}) {
  const canvas = document.createElement('canvas')
  const first = frameAt(0)
  const scale = edge / Math.max(first.width, first.height)
  const images = []
  const gif = format === 'gif' && gifSequence(fps, loop)
  const video = format === 'webm'
  // The real-time recorder needs the raster sources decoded before it starts.
  // Keep one reference per image, not an entire transformed timeline.
  const sources = new Map()
  for (let i = 0; i < count; i++) {
    signal.throwIfAborted()
    const doc = i ? frameAt(i) : first
    for (const layer of doc.layers) {
      for (const item of layer.items) {
        if (item.raster) sources.set(item.raster, item)
      }
      const pending = pendingImages(layer.items)
      if (pending.length) await Promise.all(pending)
    }
    if (video) {
      if (i % 20 === 0) await yieldToUI()
      continue
    }
    render(doc, canvas, { s: scale, transparent })
    if (gif) {
      gif.add(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height))
      await yieldToUI()
    } else {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve))
      if (!blob) throw Error('PNG 변환 실패')
      images.push({ name: 'frame-' + String(i + 1).padStart(4, '0') + '.png', blob })
    }
    progress((i + 1) / count)
  }
  signal.throwIfAborted()
  if (!video) return gif ? gif.finish() : imageZip(images)
  const movie = {
    fps,
    frameCount: count,
    duration: (count * 1000) / fps,
    frameAt: (ms) => ({ doc: frameAt(Math.min(count - 1, Math.round((ms * fps) / 1000))) }),
    audio,
  }
  const paint = painter(canvas, first, edge)
  const result = await encodeMovie(canvas, paint, movie, webmType(canvas), signal, progress)
  sources.clear()
  if (!result) return null
  const blob = new Blob(result.parts, { type: result.type })
  return blob.size >= 256 ? blob : null
}
