import './publish.css'
import { icon } from '../ui/icons.js'
import { download } from './store.js'
import { pageWarnings, planStrips, imageZip, imagePdf } from './publish-output.js'
import { comicMovie, saveComicMovie } from './publish-movie.js'

function controls() {
  return `
    <div class="pub-head">
      <button data-view="preview">${icon('Eye', 17)}미리보기</button>
      <button data-view="export">${icon('Download', 17)}내보내기</button>
      <button data-close aria-label="닫기">${icon('X')}</button>
    </div>
    <div class="pub-main">
      <section class="pub-reader" aria-label="독자 화면">
        <div class="pub-navigation">
          <button aria-label="이전 페이지">${icon('ArrowLeft', 17)}</button>
          <span aria-live="polite"></span>
          <button aria-label="다음 페이지">${icon('ArrowRight', 17)}</button>
        </div>
        <div class="pub-viewport" tabindex="0" aria-label="만화 읽기"><div></div></div>
        <div class="pub-reading" role="group" aria-label="읽기 방식">
          <button data-reading="pages">한 장씩</button>
          <button data-reading="scroll">세로 스크롤</button>
        </div>
      </section>
      <form class="pub-options">
        <h2></h2>
        <fieldset>
          <label>저장 범위
            <select name="scope">
              <option value="current">현재 페이지</option>
              <option value="all">전체 페이지</option>
              <option value="strip">세로로 이어서 분할</option>
            </select>
          </label>
          <label>최대 분할 높이 (px)
            <input name="limit" type="number" min="256" max="4096" value="1280" required>
            <small>페이지 사이 여백을 포함하고 가급적 컷이나 대사를 피해 나눠요.</small>
          </label>
          <label>파일 형식
            <select name="format">
              <option value="png">PNG</option>
              <option value="jpg">JPEG</option>
              <option value="pdf">PDF 만화책</option>
              <option value="webm">WebM 제작 과정</option>
            </select>
          </label>
          <label>JPEG 화질 (%)<input name="quality" type="number" min="10" max="100" required value="92"></label>
          <label>재생 속도
            <select name="speed">
              <option value="0.5">0.5배</option>
              <option value="1" selected>1배</option>
              <option value="2">2배</option>
              <option value="4">4배</option>
            </select>
            <small>컷마다 뒤쪽 요소부터 차례로 보여 주고 완성된 페이지에서 잠시 멈춰요.</small>
          </label>
        </fieldset>
        <div class="pub-notes"></div>
        <div class="pub-count"></div>
        <button type="submit" class="primary"></button>
        <button type="button" class="soft" data-cancel hidden>영상 저장 취소</button>
        <p role="status"></p>
      </form>
    </div>`
}

// Replace offscreen canvases with placeholders of exactly the same aspect.
// This keeps scroll positions stable without retaining every rendered page.
function reader(root, book, renderPage, initial, onPage) {
  const viewport = root.querySelector('.pub-viewport')
  const paper = viewport.firstElementChild
  const [previous, next] = root.querySelectorAll('.pub-navigation button')
  const counter = root.querySelector('.pub-navigation span')
  const modes = root.querySelectorAll('[data-reading]')
  let index = initial,
    reading = book.mode,
    slots = [],
    lastTop = 0
  const { pages, width } = book
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) paint(target)
        else target.replaceChildren()
      }
    },
    { root: viewport, rootMargin: '400px 0px' },
  )
  async function paint(slot) {
    const holder = document.createElement('span')
    slot.replaceChildren(holder)
    try {
      const canvas = await renderPage(Number(slot.dataset.page), Math.min(1, 840 / width))
      if (holder.isConnected) holder.replaceWith(canvas)
    } catch {
      holder.textContent = '페이지를 불러올 수 없어요.'
    }
  }
  function update() {
    previous.disabled = !index
    next.disabled = index === pages.length - 1
    counter.textContent = index + 1 + ' / ' + pages.length
    onPage(index)
  }
  function show() {
    observer.disconnect()
    paper.replaceChildren()
    slots = []
    for (const button of modes) button.setAttribute('aria-pressed', button.dataset.reading === reading)
    const scroll = reading === 'scroll'
    for (const [i, page] of pages.entries()) {
      if (!scroll && i !== index) continue
      const slot = document.createElement('div')
      slot.dataset.page = i
      slot.setAttribute('aria-label', i + 1 + '페이지')
      slot.style.aspectRatio = width + ' / ' + page.height
      paper.append(slot)
      slots.push(slot)
      observer.observe(slot)
      if (scroll && i !== pages.length - 1 && page.gap) {
        const spacer = document.createElement('div')
        spacer.style.aspectRatio = width + ' / ' + page.gap
        paper.append(spacer)
      }
    }
    viewport.scrollTop = scroll ? slots[index].offsetTop : 0
    lastTop = viewport.scrollTop
    update()
  }
  function step(direction) {
    const target = index + direction
    if (!pages[target]) return
    index = target
    if (reading === 'pages') show()
    else {
      viewport.scrollTop = slots[index].offsetTop
      lastTop = viewport.scrollTop
      update()
    }
  }
  viewport.onscroll = () => {
    if (reading !== 'scroll' || !viewport.clientHeight || lastTop === viewport.scrollTop) return
    const y = viewport.scrollTop
    lastTop = y
    let current = index
    while (current > 0 && slots[current].offsetTop > y + 1) current--
    while (slots[current + 1] && slots[current + 1].offsetTop <= y + 1) current++
    if (y + viewport.clientHeight >= viewport.scrollHeight - 1) current = slots.length - 1
    if (current !== index) {
      index = current
      update()
    }
  }
  previous.onclick = () => step(-1)
  next.onclick = () => step(1)
  for (const button of modes)
    button.onclick = () => {
      reading = button.dataset.reading
      show()
    }
  let touch
  viewport.onpointerdown = (event) => {
    if (!event.isPrimary || event.button || reading !== 'pages') return
    touch = event
    viewport.setPointerCapture(event.pointerId)
  }
  viewport.onpointerup = (event) => {
    if (!touch || event.pointerId !== touch.pointerId) return
    const dx = event.clientX - touch.clientX
    if (Math.abs(dx) > Math.max(40, Math.abs(event.clientY - touch.clientY))) step(dx > 0 ? -1 : 1)
    touch = null
  }
  viewport.onpointercancel = () => {
    touch = null
  }
  root.addEventListener('keydown', (event) => {
    if (event.target.closest('form')) return
    if (event.key === 'ArrowLeft') step(-1)
    if (event.key === 'ArrowRight') step(1)
  })
  root.addEventListener('close', () => observer.disconnect())
  return show
}

async function save(book, renderPage, jobs, format, quality, progress) {
  const images = []
  const title = (book.title || '만화').replace(/[\\/:*?"<>|]/g, '_')
  const mime = format === 'png' ? 'image/png' : 'image/jpeg'
  let source, last
  for (const [i, job] of jobs.entries()) {
    progress(i + 1)
    let canvas
    if (job.pieces) {
      canvas = document.createElement('canvas')
      canvas.width = book.width
      canvas.height = job.height
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      for (const { index, sy, dy, height } of job.pieces) {
        if (last !== index) {
          source = await renderPage(index)
          last = index
        }
        ctx.drawImage(source, 0, sy, book.width, height, 0, dy, book.width, height)
      }
    } else canvas = await renderPage(job.index)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, quality))
    if (!blob) throw new Error('이미지 변환 실패')
    const number = String((job.index ?? i) + 1).padStart(3, '0')
    images.push({
      name: `${title}-${number}.${format}`,
      blob,
      width: canvas.width,
      height: canvas.height,
    })
  }
  if (format === 'pdf') return { blob: imagePdf(images), name: title + '.pdf' }
  if (images.length === 1) return images[0]
  return { blob: await imageZip(images), name: title + '.zip' }
}

export function openPublisher({ book, index = 0, renderPage, renderProgress, mode = 'preview' }) {
  const root = document.createElement('dialog')
  root.className = 'comic-publisher'
  root.setAttribute('aria-label', '만화 미리보기 및 내보내기')
  root.innerHTML = controls()
  document.body.append(root)
  const find = (selector) => root.querySelector(selector)
  const form = find('form')
  const { scope, format, quality, limit, speed } = form.elements
  if (!renderProgress) format.querySelector('[value=webm]').remove()
  const button = find('[type=submit]')
  const cancel = find('[data-cancel]')
  const status = find('[role=status]')
  const options = find('fieldset')
  const views = root.querySelectorAll('[data-view]')
  const warnings = pageWarnings(book)
  let jobs, movie, recording
  cancel.onclick = () => recording?.abort()
  find('h2').textContent = book.title || '만화'
  scope.value = book.mode === 'scroll' ? 'strip' : 'all'
  const show = reader(root, book, renderPage, index, (page) => {
    index = page
    if (!options.disabled) refresh()
  })
  function refresh() {
    status.textContent = ''
    const video = format.value === 'webm'
    scope.querySelector('[value=strip]').disabled = video
    if (video && scope.value === 'strip') scope.value = 'all'
    const strip = scope.value === 'strip'
    const pdf = format.value === 'pdf'
    limit.parentElement.hidden = limit.disabled = !strip
    speed.parentElement.hidden = speed.disabled = !video
    quality.parentElement.hidden = quality.disabled = !pdf && format.value !== 'jpg'
    jobs = strip
      ? limit.validity.valid
        ? planStrips(book.pages, limit.valueAsNumber)
        : []
      : scope.value === 'current'
        ? [{ index }]
        : book.pages.map((_, index) => ({ index }))
    movie = video ? comicMovie(book, jobs, Number(speed.value)) : null
    const name = video ? 'WebM' : pdf ? 'PDF' : jobs.length > 1 ? 'ZIP' : format.value.toUpperCase()
    button.textContent = name + ' 저장'
    const count = find('.pub-count')
    count.textContent = video
      ? `${movie.width} × ${movie.height}px · ${(movie.duration / 1000).toFixed(1)}초`
      : jobs.length
        ? `너비 ${book.width}px · ${jobs.length}장`
        : '분할 높이를 256~4096px로 입력해 주세요.'
    const notes = find('.pub-notes')
    notes.replaceChildren()
    for (const [key, message] of [
      ['small', '작은 글자 (360px 화면에서 12px 미만)'],
      ['cropped', '컷이나 페이지 밖으로 나간 요소'],
    ]) {
      const pages =
        scope.value === 'current' ? warnings[key].filter((p) => p === index + 1) : warnings[key]
      if (!pages.length) continue
      const note = document.createElement('p')
      note.textContent = message + ' · ' + pages.join(', ') + '쪽'
      notes.append(note)
    }
  }
  form.oninput = refresh
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (options.disabled || !jobs.length) return
    const batch = jobs
    options.disabled = button.disabled = true
    try {
      if (movie) {
        recording = new AbortController()
        button.hidden = true
        cancel.hidden = false
        await saveComicMovie(book, movie, renderProgress, recording.signal, (progress) => {
          status.textContent = `영상 만드는 중 · ${Math.round(progress * 100)}%`
        })
        refresh()
        status.textContent = recording.signal.aborted
          ? '영상 저장을 취소했어요.'
          : '다운로드를 시작했어요.'
        return
      }
      const file = await save(
        book,
        renderPage,
        batch,
        format.value,
        quality.valueAsNumber / 100,
        (n) => {
          if (!root.open) throw new Error('취소')
          status.textContent = `${n} / ${batch.length}장 만드는 중…`
        },
      )
      if (root.open) {
        download(file.blob, file.name)
        refresh()
        status.textContent = '다운로드를 시작했어요.'
      }
    } catch {
      status.textContent = recording
        ? '영상을 저장하지 못했어요. WebM을 지원하는 브라우저에서 다시 시도해 주세요.'
        : '저장할 수 없어요. 분할 높이나 페이지 수를 줄여 보세요.'
    } finally {
      options.disabled = button.disabled = false
      recording = null
      button.hidden = false
      cancel.hidden = true
    }
  }
  function changeView(view) {
    root.dataset.mode = view
    form.hidden = view !== 'export'
    for (const button of views) button.setAttribute('aria-pressed', button.dataset.view === view)
    show()
  }
  for (const button of views) button.onclick = () => changeView(button.dataset.view)
  find('[data-close]').onclick = () => root.close()
  root.onkeydown = root.onkeyup = (event) => event.stopPropagation()
  root.onclose = () => {
    recording?.abort()
    root.remove()
  }
  root.showModal()
  changeView(mode)
  return root
}
