import { icon } from '../ui/icons.js'
import { replayPhotoItems, timeline } from './timeline.js'
import { painter } from './painter.js'
import { encodeMovie, frameTime, saveVideo, webmType } from './encoding.js'
import { pendingImages } from '../scene/raster.js'

const previewSize = 600
const exportSize = 960

function timeLabel(milliseconds) {
  const seconds = (milliseconds / 1000).toFixed(1)
  return `0:${seconds.padStart(4, '0')}`
}

export const waitForMoviePhotos = (history) => Promise.all(pendingImages(replayPhotoItems(history)))

export function showMovie(history, dialog) {
  if (dialog.open) return
  const source = timeline(history)
  let movie = source
  dialog.innerHTML = `
    <div class="heading">
      <h2 id="movie-title">과정 보기</h2>
      <button type="button" aria-label="닫기" id="movie-close">${icon('X', 19)}</button>
    </div>
    <canvas id="movie" aria-label="그림이 완성되는 과정" style="display:block;background:#f3f5fa"></canvas>
    <input id="movie-seek" type="range" min="0" max="1000" value="0" aria-label="재생 위치">
    <div class="line movie-controls">
      <div class="row">
        <button id="movie-play" type="button" class="soft"></button>
        <output id="movie-time" for="movie-seek" aria-live="off" style="font-variant-numeric:tabular-nums"></output>
      </div>
      <label class="row">속도
        <select id="movie-speed" aria-label="재생 속도">
          ${[0.25, 0.5, 0.75, 1, 1.5, 2, 4].map((rate) => `<option value="${rate}" ${rate === 1 ? 'selected' : ''}>${rate}×</option>`).join('')}
        </select>
      </label>
      <button id="movie-export" type="button" class="primary" title="선택한 속도로 WebM 저장">${icon('Download', 17)} WebM 저장</button>
    </div>
    <p id="movie-status" class="small" role="status" style="min-height:20px;margin-top:8px"></p>
  `
  const get = (name) => dialog.querySelector(`#movie-${name}`)
  const canvas = dialog.querySelector('#movie')
  const close = get('close')
  const seek = get('seek')
  const speed = get('speed')
  const play = get('play')
  const clock = get('time')
  const download = get('export')
  const status = get('status')
  const preview = painter(canvas, movie.final, previewSize)
  const downloadText = download.innerHTML
  const mimeType = webmType(canvas)
  const listeners = new AbortController()
  const { signal } = listeners
  let position = 0
  let playing = false
  let animate = 0
  let started = 0
  let lastFrame = -Infinity
  let recording

  function updatePlay() {
    if (playing) play.innerHTML = `${icon('Pause', 16)} 일시 정지`
    else if (position >= movie.duration) play.innerHTML = `${icon('RotateCcw', 16)} 다시 재생`
    else play.innerHTML = `${icon('Play', 16)} 재생`
  }

  function draw() {
    preview(movie.frameAt(position))
    const progress = position / movie.duration
    const current = timeLabel(position)
    const total = timeLabel(movie.duration)
    seek.value = Math.round(progress * 1000)
    seek.style.setProperty('--p', `${progress * 100}%`)
    seek.setAttribute('aria-valuetext', `${current} / ${total}`)
    clock.textContent = `${current} / ${total}`
  }

  function pause() {
    playing = false
    cancelAnimationFrame(animate)
    updatePlay()
  }

  function tick(now) {
    if (!playing) return
    const next = Math.min(movie.duration, Math.max(0, now - started))
    if (now - lastFrame >= frameTime || next >= movie.duration) {
      // Position always denotes the displayed frame, including between preview ticks.
      position = next
      draw()
      lastFrame = now
    }
    if (position >= movie.duration) pause()
    else animate = requestAnimationFrame(tick)
  }

  function start() {
    if (position >= movie.duration) position = 0
    started = performance.now() - position
    lastFrame = -Infinity
    playing = true
    updatePlay()
    animate = requestAnimationFrame(tick)
  }

  async function record() {
    if (recording) {
      recording.abort()
      recording = undefined
      speed.disabled = false
      download.innerHTML = downloadText
      status.textContent = '영상 저장을 취소했어요.'
      return
    }

    pause()
    const target = document.createElement('canvas')
    const paint = painter(target, movie.final, exportSize)
    const session = new AbortController()
    recording = session
    speed.disabled = true
    download.innerHTML = `${icon('X', 17)} 저장 취소`

    try {
      const result = await encodeMovie(target, paint, movie, mimeType, session.signal, (progress) => {
        status.textContent = `영상 만드는 중 · ${Math.round(progress * 100)}%`
      })
      if (session.signal.aborted || !dialog.open) return
      if (!result) {
        status.textContent = '이 브라우저에서 WebM 저장을 지원하지 않아요.'
        return
      }
      saveVideo(result.parts, result.type, movie.final.name)
      status.textContent = 'WebM 영상 다운로드를 시작했어요.'
    } catch {
      if (!session.signal.aborted && dialog.open) {
        status.textContent = '영상을 저장할 수 없어요. 다시 시도해 주세요.'
      }
    } finally {
      if (recording === session) {
        recording = undefined
        speed.disabled = false
        download.innerHTML = downloadText
      }
    }
  }

  close.addEventListener('click', () => dialog.close(), { signal })
  speed.addEventListener(
    'change',
    () => {
      const rate = Number(speed.value)
      const fraction = position / movie.duration
      // Preview and both WebM encoders read the same retimed sequence.
      movie = {
        final: source.final,
        duration: source.duration / rate,
        frameAt: (time) => source.frameAt(time * rate),
      }
      position = fraction * movie.duration
      if (playing) started = performance.now() - position
      draw()
    },
    { signal },
  )
  seek.addEventListener(
    'input',
    () => {
      pause()
      position = (movie.duration * Number(seek.value)) / 1000
      draw()
      updatePlay()
    },
    { signal },
  )
  play.addEventListener(
    'click',
    () => {
      if (playing) pause()
      else start()
    },
    { signal },
  )
  download.addEventListener('click', record, { signal })
  const previousLabel = dialog.getAttribute('aria-labelledby')
  dialog.addEventListener(
    'close',
    () => {
      const current = dialog.querySelector('#movie') === canvas
      if (current && dialog.open) return
      pause()
      recording?.abort()
      if (current && dialog.getAttribute('aria-labelledby') === 'movie-title') {
        if (previousLabel) dialog.setAttribute('aria-labelledby', previousLabel)
        else dialog.removeAttribute('aria-labelledby')
      }
      listeners.abort()
    },
    { signal },
  )

  if (!mimeType && typeof VideoEncoder === 'undefined') {
    download.disabled = true
    status.textContent = '이 브라우저에서 WebM 저장을 지원하지 않아요.'
  }
  dialog.setAttribute('aria-labelledby', 'movie-title')
  draw()
  dialog.showModal()
  start()
}
