import { webm } from './webm.js'

const defaultFps = 24
export const frameTime = 1000 / defaultFps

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

// Opus packets are 20 ms of 48 kHz PCM. Limit decoding input to the timeline,
// and interleave packets with video using media time, independent of paint speed.
async function encodeOpus(buffer, duration, signal) {
  const channels = Math.min(2, buffer.numberOfChannels)
  const chunks = []
  let header, failure
  const encoder = new AudioEncoder({
    output(chunk, metadata) {
      if (metadata.decoderConfig?.description)
        header = new Uint8Array(metadata.decoderConfig.description)
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      const time = chunks.length * 20
      if (time < duration) chunks.push({ data, audio: true, key: true, time })
    },
    error(error) {
      failure = error
    },
  })
  try {
    const sampleRate = 48000
    encoder.configure({ codec: 'opus', sampleRate, numberOfChannels: channels, bitrate: 96000 })
    const samples = new Float32Array(960 * channels)
    const length = Math.min(buffer.length, Math.ceil((duration * sampleRate) / 1000))
    for (let offset = 0; offset < length; offset += 960) {
      signal.throwIfAborted()
      if (failure) throw failure
      samples.fill(0)
      for (let i = 0; i < channels; i++)
        buffer.copyFromChannel(samples.subarray(i * 960, (i + 1) * 960), i, offset)
      const data = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: 960,
        numberOfChannels: channels,
        timestamp: Math.round((offset * 1e6) / sampleRate),
        data: samples,
      })
      try {
        encoder.encode(data)
      } finally {
        data.close()
      }
      while (encoder.encodeQueueSize > 100 && !failure && !signal.aborted)
        await new Promise((resolve) => setTimeout(resolve, 0))
    }
    await encoder.flush()
    if (!header?.length || !chunks.length || failure) throw Error('Opus encoding failed')
    return { header, channels, chunks }
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }
}

async function encodeFrames(canvas, paint, movie, signal, progress) {
  if (typeof VideoEncoder === 'undefined') return null
  if (movie.audio && typeof AudioEncoder === 'undefined') return null
  const fps = movie.fps ?? defaultFps
  const interval = 1000 / fps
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

    const frameCount = movie.frameCount ?? Math.ceil(movie.duration / interval)
    for (let i = 0; i < frameCount; i++) {
      if (signal.aborted) return null
      if (failure) throw failure
      paint(movie.frameAt(i * interval))
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round(i * interval * 1000),
        duration: Math.round(interval * 1000),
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
    const audio = movie.audio && (await encodeOpus(movie.audio, movie.duration, signal))
    return {
      parts: webm(chunks, canvas.width, canvas.height, frameCount * interval, fps, audio),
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
  const fps = movie.fps ?? defaultFps
  const interval = 1000 / fps
  return new Promise((resolve, reject) => {
    let stream
    let recorder
    let timer
    let audioContext
    let settled = false
    const parts = []

    function finish(error, video = null) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      if (recorder && recorder.state !== 'inactive') recorder.stop()
      stream?.getTracks().forEach((track) => track.stop())
      audioContext?.close()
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
      let sound
      if (movie.audio) {
        audioContext = new AudioContext()
        const destination = audioContext.createMediaStreamDestination()
        sound = audioContext.createBufferSource()
        sound.buffer = movie.audio
        sound.connect(destination)
        stream.addTrack(destination.stream.getAudioTracks()[0])
        mimeType = 'video/webm'
      }
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3500000 })
      recorder.ondataavailable = (event) => {
        if (!settled && event.data.size) parts.push(event.data)
      }
      recorder.onerror = (event) => finish(event.error || new Error('Recording failed'))
      recorder.onstop = () => finish(null, { parts, type: recorder.mimeType })
      recorder.start()
      sound?.start()
      const start = performance.now()

      function recordFrame() {
        if (settled) return
        try {
          const elapsed = Math.min(movie.duration, performance.now() - start)
          if (elapsed >= movie.duration) {
            recorder.stop()
            return
          }
          track?.requestFrame?.()
          const index = Math.floor(elapsed / interval)
          paint(movie.frameAt(index * interval))
          progress(elapsed / movie.duration)
          const next = Math.min(movie.duration, (index + 1) * interval)
          timer = setTimeout(recordFrame, Math.ceil(start + next - performance.now()))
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
