import { icon } from '../ui/icons.js'
import { timeline } from './timeline.js'
import { painter } from './painter.js'
import { encodeMovie, frameTime, saveVideo, webmType } from './encoding.js'

const previewSize = 600
const exportSize = 960

function timeLabel(milliseconds) {
  const seconds = Math.round(milliseconds / 1000)
  return `0:${String(seconds).padStart(2, '0')}`
}

export function showMovie(history, dialog) {
  if (dialog.open) return
  const movie = timeline(history)
  dialog.innerHTML = `
    <div class="heading">
      <h2 id="movie-title">타임랩스</h2>
      <button type="button" aria-label="닫기" id="movie-close">${icon('X', 19)}</button>
    </div>
    <canvas id="movie" aria-label="그림이 완성되는 과정" style="display:block;background:#f3f5fa"></canvas>
    <input id="movie-seek" type="range" min="0" max="1000" value="0" aria-label="재생 위치">
    <div class="line" style="margin-top:13px;flex-wrap:wrap">
      <div class="row">
        <button id="movie-play" type="button" class="soft"></button>
        <output id="movie-time" for="movie-seek" aria-live="off" style="font-variant-numeric:tabular-nums"></output>
      </div>
      <button id="movie-export" type="button" class="primary">${icon('Download', 17)} WebM 저장</button>
    </div>
    <p id="movie-status" class="small" role="status" style="min-height:20px;margin-top:8px"></p>
  `
  const get = (name) => dialog.querySelector(`#movie-${name}`)
  const canvas = dialog.querySelector('#movie')
  const close = get('close')
  const seek = get('seek')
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
    position = Math.min(movie.duration, now - started)
    if (now - lastFrame >= frameTime || position >= movie.duration) {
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
      download.innerHTML = downloadText
      status.textContent = '영상 저장을 취소했어요.'
      return
    }

    pause()
    const target = document.createElement('canvas')
    const paint = painter(target, movie.final, exportSize)
    const session = new AbortController()
    recording = session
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
        download.innerHTML = downloadText
      }
    }
  }

  close.addEventListener('click', () => dialog.close(), { signal })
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
