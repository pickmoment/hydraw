import './output.css'
import { icon } from '../ui/icons.js'
import { download } from '../comic/store.js'
import { createFrameRenderer } from '../scene/render.js'
import { pixelSize } from '../scene/canvas.js'
import { movieSize } from '../movie/painter.js'
import { exportAnimation } from './output-files.js'

async function decodeMusic(data) {
  const bytes = await (await fetch(data)).arrayBuffer()
  return new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes)
}

function readMusic(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error)
    reader.onload = () => resolve(reader.result)
    reader.readAsDataURL(file)
  })
}

export function openOutput({
  frameAt,
  tracks,
  count,
  fps,
  name,
  loop,
  index = 0,
  audio,
  saveAudio,
  mode = 'play',
}) {
  const render = createFrameRenderer()
  const doc = frameAt(0)
  let displayed
  const edge = Math.max(doc.width, doc.height)
  const dialog = document.createElement('dialog')
  dialog.className = 'animation-output'
  dialog.setAttribute('aria-label', '애니메이션 미리보기 및 내보내기')
  dialog.innerHTML = `
    <div class="heading">
      <h2></h2>
      <button data-settings class="soft">${icon('Download', 16)} 내보내기</button>
      <button data-close aria-label="닫기">${icon('X', 18)}</button>
    </div>
    <div class="anim-screen"><canvas aria-label="애니메이션 미리보기"></canvas></div>
    <fieldset class="anim-transport">
      <input type="range" min="0" max="${count - 1}" aria-label="재생 위치">
      <div>
        <button class="primary" data-play autofocus></button>
        <button data-start aria-label="처음으로" title="처음으로">${icon('RotateCcw', 17)}</button>
        <output aria-live="off"></output>
        <label><input type="checkbox" data-loop>반복</label>
      </div>
      <div>
        <input type="file" hidden accept="audio/*">
        <button data-add class="soft">${icon('Volume2', 16)} 배경음악</button>
        <span data-music></span>
        <button data-remove aria-label="배경음악 삭제" title="배경음악 삭제">${icon('Trash2', 16)}</button>
      </div>
    </fieldset>
    <section>
      <fieldset class="anim-settings">
        <label>파일 형식
          <select name="format">
            <option value="webm">WebM 동영상</option>
            <option value="gif">GIF 애니메이션</option>
            <option value="zip">PNG 시퀀스 (ZIP)</option>
          </select>
        </label>
        <label>출력 크기<select name="size"></select></label>
        <label><input type="checkbox" data-transparent>투명 배경</label>
        <label><input type="checkbox" data-sound checked>배경음악 포함</label>
      </fieldset>
      <div class="anim-save">
        <span></span><button class="primary" data-save></button>
      </div>
    </section>
    <div role="status"></div>`
  const get = (selector) => dialog.querySelector(selector)
  const canvas = get('canvas')
  const seek = get('[type=range]')
  const repeat = get('[data-loop]')
  const play = get('[data-play]')
  const file = get('[type=file]')
  const music = get('[data-music]')
  const player = new Audio()
  const format = get('[name=format]')
  const size = get('[name=size]')
  const transparent = get('[data-transparent]')
  const sound = get('[data-sound]')
  const status = get('[role=status]')
  const save = get('[data-save]')
  const settings = get('[data-settings]')
  const total = count / fps
  let playing = false,
    started,
    tickId,
    session,
    decoded
  get('h2').textContent = name || '애니메이션'
  repeat.checked = loop

  function draw(i) {
    index = i
    const picture = frameAt(i)
    if (picture !== displayed) {
      render(picture, canvas, { s: Math.min(1, 900 / edge) })
      displayed = picture
    }
    seek.value = i
    seek.style.setProperty('--p', (count === 1 ? 100 : (i * 100) / (count - 1)) + '%')
    get('output').textContent = `${i + 1} / ${count} 프레임`
    seek.setAttribute('aria-valuetext', get('output').textContent)
  }

  function pause() {
    playing = false
    cancelAnimationFrame(tickId)
    player.pause()
    play.innerHTML = icon('Play', 16) + ' 재생'
  }

  function startMusic(offset) {
    if (!audio) return
    player.pause()
    player.currentTime = offset
    if (offset >= player.duration) return
    player.play().catch((error) => {
      if (error.name !== 'AbortError') status.textContent = '배경음악을 재생할 수 없어요.'
    })
  }

  function tick(now) {
    if (!playing) return
    let time = Math.max(0, (now - started) / 1000)
    if (time >= total) {
      if (!repeat.checked) {
        if (index !== count - 1) draw(count - 1)
        pause()
        return
      }
      time %= total
      started = now - time * 1000
      startMusic(time)
    }
    const next = Math.min(count - 1, Math.floor(time * fps))
    if (index !== next) draw(next)
    tickId = requestAnimationFrame(tick)
  }

  function start() {
    if (index === count - 1) draw(0)
    started = performance.now() - (index * 1000) / fps
    playing = true
    play.innerHTML = icon('Pause', 16) + ' 일시 정지'
    startMusic(index / fps)
    tickId = requestAnimationFrame(tick)
  }
  play.onclick = () => (playing ? pause() : start())
  get('[data-start]').onclick = () => {
    pause()
    draw(0)
  }
  seek.oninput = () => {
    pause()
    draw(seek.valueAsNumber)
  }

  function update(message = '') {
    const video = format.value === 'webm'
    const png = format.value === 'zip'
    transparent.parentElement.hidden = !png
    sound.parentElement.hidden = !(video && audio)
    const ext = png ? 'PNG ZIP' : video ? 'WebM' : 'GIF'
    save.innerHTML = icon('Download', 16) + ' ' + ext + ' 저장'
    const duration = Number(total.toFixed(2))
    get('.anim-save span').textContent = `${fps} fps · ${duration}초 · ${count}장`
    status.textContent = message
  }
  function changeFormat() {
    size.replaceChildren()
    for (const width of new Set([edge, 1920, 1280, 960, 640, 480])) {
      if (width > edge) continue
      const px = format.value === 'webm' ? movieSize(doc, width) : pixelSize(width / edge, doc)
      size.add(new Option(`${px.width} × ${px.height} px`, width))
    }
    size.value = Math.min(edge, format.value === 'gif' ? 640 : format.value === 'webm' ? 1280 : edge)
    update()
  }
  format.onchange = changeFormat
  function showSettings(open) {
    settings.setAttribute('aria-expanded', open)
    get('section').hidden = !open
  }
  settings.onclick = () => showSettings(get('section').hidden)

  function showMusic() {
    if (audio) player.src = audio.data
    else player.removeAttribute('src')
    music.textContent = audio?.name || '오디오 파일 추가 · 최대 20 MB'
    get('[data-remove]').hidden = !audio
    update()
  }
  get('[data-add]').onclick = () => {
    pause()
    file.click()
  }
  get('[data-remove]').onclick = () => {
    pause()
    saveAudio(null)
    decoded = audio = null
    showMusic()
  }
  function lock(value) {
    for (const group of dialog.querySelectorAll('fieldset')) group.disabled = value
    settings.disabled = value
  }
  file.onchange = async () => {
    const selected = file.files[0]
    file.value = ''
    if (!selected) return
    if (selected.size > 20 * 1024 * 1024 || !/^audio\/[a-z\d.+-]+$/i.test(selected.type)) {
      status.textContent = '20 MB 이하의 오디오 파일을 선택해 주세요.'
      return
    }
    pause()
    lock(true)
    save.disabled = true
    status.textContent = '배경음악을 불러오는 중…'
    try {
      const data = await readMusic(selected)
      const buffer = await decodeMusic(data)
      if (!dialog.open) return
      const next = { name: selected.name, data }
      saveAudio(next)
      decoded = buffer
      audio = next
      sound.checked = true
      showMusic()
      draw(0)
    } catch {
      status.textContent = '배경음악을 읽지 못했어요. 다른 오디오 파일을 선택해 주세요.'
    } finally {
      lock(false)
      save.disabled = false
    }
  }

  save.onclick = async () => {
    if (session) return session.abort()
    pause()
    lock(true)
    save.textContent = '저장 취소'
    session = new AbortController()
    const { signal } = session
    status.textContent = '저장 준비 중…'
    try {
      const include = format.value === 'webm' && audio && sound.checked
      if (include) decoded ??= await decodeMusic(audio.data)
      const blob = await exportAnimation({
        frameAt,
        tracks,
        count,
        fps,
        loop: repeat.checked,
        signal,
        edge: Number(size.value),
        format: format.value,
        audio: include ? decoded : null,
        transparent: format.value === 'zip' && transparent.checked,
        progress: (value) => (status.textContent = `파일 만드는 중 · ${Math.round(value * 100)}%`),
      })
      signal.throwIfAborted()
      if (!blob) {
        status.textContent = 'WebM을 저장할 수 없어요. 다른 형식이나 브라우저를 선택해 주세요.'
        return
      }
      const title = (name || '애니메이션').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
      if (dialog.open) download(blob, title + '.' + format.value)
      status.textContent = '다운로드를 시작했어요.'
    } catch {
      status.textContent = signal.aborted
        ? '저장을 취소했어요.'
        : '저장하지 못했어요. 출력 크기를 줄이거나 다른 형식을 선택해 주세요.'
    } finally {
      session = null
      lock(false)
      update(status.textContent)
    }
  }
  get('[data-close]').onclick = () => dialog.close()
  dialog.onclose = () => {
    pause()
    session?.abort()
    player.removeAttribute('src')
    player.load()
    dialog.remove()
  }
  dialog.onkeydown = dialog.onkeyup = (event) => event.stopPropagation()
  showMusic()
  changeFormat()
  showSettings(mode === 'export')
  draw(mode === 'play' ? 0 : index)
  document.body.append(dialog)
  dialog.showModal()
  if (mode === 'play') start()
  else pause()
  return dialog
}
