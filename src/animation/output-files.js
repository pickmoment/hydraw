import { GIFEncoder, applyPalette, quantize } from 'gifenc/dist/gifenc.esm.js'
import { imageZip } from '../comic/publish-output.js'
import { encodeMovie, webmType } from '../movie/encoding.js'
import { painter } from '../movie/painter.js'
import { pendingImages } from '../scene/raster.js'
import { createFrameRenderer } from '../scene/render.js'

export function gifSequence(fps, loop) {
  const gif = GIFEncoder()
  let count = 0,
    last
  // GIF stores hundredths of a second. Round boundaries to avoid cumulative drift.
  const time = (index) => Math.round((index * 100) / fps)
  function repeat() {
    const { pixels, width, height, palette } = last
    gif.writeFrame(pixels, width, height, {
      palette,
      delay: (time(count + 1) - time(count)) * 10,
      repeat: loop ? 0 : -1,
    })
    count++
  }
  return {
    repeat,
    add({ data, width, height }) {
      const palette = quantize(data, 256)
      last = { palette, width, height, pixels: applyPalette(data, palette) }
      repeat()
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
  tracks,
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
  if (format !== 'webm') {
    const images = []
    const gif = format === 'gif' && gifSequence(fps, loop)
    const render = createFrameRenderer()
    let last, png
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted()
      const doc = i ? frameAt(i) : first
      if (doc !== last) {
        const pending = doc.layers.flatMap((layer) => pendingImages(layer.items))
        if (pending.length) await Promise.all(pending)
        signal.throwIfAborted()
        render(doc, canvas, { s: scale, transparent })
        if (!gif) {
          png = await new Promise((resolve) => canvas.toBlob(resolve))
          if (!png) throw Error('PNG 변환 실패')
        }
      }
      // Preserve every frame and its timing, even on a long hold.
      if (gif) {
        if (doc === last) gif.repeat()
        else gif.add(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height))
        await yieldToUI()
      } else {
        images.push({ name: 'frame-' + String(i + 1).padStart(4, '0') + '.png', blob: png })
      }
      last = doc
      progress((i + 1) / count)
    }
    signal.throwIfAborted()
    return gif ? gif.finish() : imageZip(images)
  }
  // Motion never creates new image sources. Decode the original cels once
  // before recording, without first calculating every interpolated frame.
  const seen = new Set()
  for (const track of tracks)
    for (const { items } of track) {
      if (seen.has(items)) continue
      seen.add(items)
      signal.throwIfAborted()
      const pending = pendingImages(items.filter((item) => item.raster && !item.workOnly))
      if (pending.length) await Promise.all(pending)
      if (seen.size % 50 === 0) await yieldToUI()
    }
  signal.throwIfAborted()
  const movie = {
    fps,
    frameCount: count,
    duration: (count * 1000) / fps,
    frameAt: (ms) => ({ doc: frameAt(Math.min(count - 1, Math.round((ms * fps) / 1000))) }),
    audio,
  }
  const paint = painter(canvas, first, edge)
  const result = await encodeMovie(canvas, paint, movie, webmType(canvas), signal, progress)
  if (!result) return null
  const blob = new Blob(result.parts, { type: result.type })
  return blob.size >= 256 ? blob : null
}
