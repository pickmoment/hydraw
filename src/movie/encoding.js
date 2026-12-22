import { webm } from './webm.js'

const fps = 24
export const frameTime = 1000 / fps

export function webmType(canvas) {
  if (!canvas.captureStream || typeof MediaRecorder === 'undefined') return ''
  return (
    ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'].find((type) =>
      MediaRecorder.isTypeSupported?.(type),
    ) || ''
  )
}

export function saveVideo(parts, mimeType, name) {
  const blob = new Blob(parts, { type: mimeType })
  // An encoder that received no frames can still return a WebM header.
  if (blob.size < 256) throw new Error('Empty video')
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'Hydraw'}-타임랩스.webm`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

async function encodeFrames(canvas, paint, movie, signal, progress) {
  if (typeof VideoEncoder === 'undefined') return null
  const config = {
    codec: 'vp8',
    width: canvas.width,
    height: canvas.height,
    bitrate: 3500000,
    framerate: fps,
  }
  let encoder
  const closeEncoder = () => {
    if (encoder && encoder.state !== 'closed') encoder.close()
  }

  try {
    const { supported } = await VideoEncoder.isConfigSupported(config)
    if (signal.aborted || !supported) return null
    const chunks = []
    let failure
    encoder = new VideoEncoder({
      output(chunk) {
        const data = new Uint8Array(chunk.byteLength)
        chunk.copyTo(data)
        chunks.push({ data, key: chunk.type === 'key', time: Math.round(chunk.timestamp / 1000) })
      },
      error(error) {
        failure = error
      },
    })
    signal.addEventListener('abort', closeEncoder, { once: true })
    encoder.configure(config)

    const frameCount = Math.ceil(movie.duration / frameTime)
    for (let i = 0; i < frameCount; i++) {
      if (signal.aborted) return null
      if (failure) throw failure
      paint(movie.frameAt(i * frameTime))
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round(i * frameTime * 1000),
        duration: Math.round(frameTime * 1000),
      })
      try {
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 })
      } finally {
        frame.close()
      }
      if (i % 4 === 0 || encoder.encodeQueueSize > 8) {
        progress((i + 1) / frameCount)
        if (encoder.encodeQueueSize > 8) await encoder.flush()
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
    }

    await encoder.flush()
    if (signal.aborted || failure || !chunks.length) return null
    return {
      parts: webm(chunks, canvas.width, canvas.height, frameCount * frameTime, fps),
      type: 'video/webm',
    }
  } catch {
    return null
  } finally {
    signal.removeEventListener('abort', closeEncoder)
    closeEncoder()
  }
}

function recordCanvas(canvas, paint, movie, mimeType, signal, progress) {
  return new Promise((resolve, reject) => {
    let stream
    let recorder
    let timer
    let settled = false
    const parts = []

    function finish(error, video = null) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      if (recorder && recorder.state !== 'inactive') recorder.stop()
      stream?.getTracks().forEach((track) => track.stop())
      if (error) reject(error)
      else resolve(video)
    }
    const cancel = () => finish()
    signal.addEventListener('abort', cancel, { once: true })

    try {
      paint(movie.frameAt(0))
      // Request each frame ourselves so the final still is captured as well.
      stream = canvas.captureStream(0)
      let track = stream.getVideoTracks()[0]
      if (!track?.requestFrame) {
        stream.getTracks().forEach((entry) => entry.stop())
        stream = canvas.captureStream(fps)
        track = stream.getVideoTracks()[0]
      }
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3500000 })
      recorder.ondataavailable = (event) => {
        if (!settled && event.data.size) parts.push(event.data)
      }
      recorder.onerror = (event) => finish(event.error || new Error('Recording failed'))
      recorder.onstop = () => finish(null, { parts, type: recorder.mimeType })
      recorder.start()
      const start = performance.now()

      function recordFrame() {
        if (settled) return
        try {
          const elapsed = Math.min(movie.duration, performance.now() - start)
          track?.requestFrame?.()
          paint(movie.frameAt(elapsed))
          progress(elapsed / movie.duration)
          if (elapsed < movie.duration) timer = setTimeout(recordFrame, frameTime)
          else timer = setTimeout(() => recorder.stop(), frameTime)
        } catch (error) {
          finish(error)
        }
      }

      recordFrame()
    } catch (error) {
      finish(error)
    }
  })
}

export async function encodeMovie(canvas, paint, movie, mimeType, signal, progress) {
  const encoded = await encodeFrames(canvas, paint, movie, signal, progress)
  if (signal.aborted || encoded || !mimeType) return encoded
  return recordCanvas(canvas, paint, movie, mimeType, signal, progress)
}
