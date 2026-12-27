import { icon } from '../ui/icons.js'
import { sound } from '../audio/sound.js'
import { visiblePaintLayers } from '../scene/hierarchy.js'
import { withoutWorkOnlyPhotos } from '../scene/photo-mode.js'
import { pendingImages, rasterImage } from '../scene/raster.js'
import { render } from '../scene/render.js'
import { createStudioEngine } from './model.js'

const clamp = (v, max) => Math.max(0, Math.min(max, v))

function button(label, symbol, action) {
  const b = document.createElement('button')
  b.title = label
  b.setAttribute('aria-label', label)
  b.innerHTML = icon(symbol, 16)
  b.onclick = action
  return b
}

// The shelf belongs to the stage, outside the inspector (which is replaced
// on every settings change). Fractional positions keep handles in reach on resize.
function floatingSheet(context, kind, title, tools, body) {
  const stage = document.querySelector('#stage')
  if (!document.querySelector('#inspector').offsetWidth) context.close()
  let shelf = stage.querySelector('.studio-shelf')
  if (!shelf) {
    shelf = document.createElement('div')
    shelf.className = 'studio-shelf'
    stage.append(shelf)
    shelf.onwheel = (e) => e.stopPropagation()
    for (const event of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
      shelf.addEventListener(event, (e) => e.stopPropagation())
    }
  }
  const sheet = document.createElement('section')
  sheet.className = 'studio-float ' + kind
  sheet.setAttribute('aria-label', title)
  sheet.innerHTML = `<div class="studio-float-bar">
    <button class="studio-grip" aria-label="${title} 이동" title="끌거나 방향키로 이동">${icon('GripVertical', 15)}${title}</button>
  </div>`
  const bar = sheet.firstElementChild
  const grip = bar.firstElementChild
  const fold = button(title + ' 접기', 'ChevronDown', () => {
    body.hidden = !body.hidden
    fold.setAttribute('aria-expanded', !body.hidden)
    fold.title = title + (body.hidden ? ' 펼치기' : ' 접기')
    fold.setAttribute('aria-label', fold.title)
  })
  fold.setAttribute('aria-expanded', true)
  bar.append(
    ...tools,
    fold,
    button(title + ' 닫기', 'X', () => sheet.remove()),
  )
  sheet.append(body)
  shelf.querySelector('.' + kind)?.remove()
  shelf.append(sheet)
  const bringForward = () => {
    for (const item of shelf.children) item.classList.toggle('front', item === sheet)
  }
  sheet.onpointerdown = bringForward
  sheet.addEventListener('focusin', bringForward)
  bringForward()
  function position(x, y) {
    const w = Math.max(1, shelf.clientWidth - sheet.offsetWidth)
    const h = Math.max(1, shelf.clientHeight - sheet.offsetHeight)
    sheet.style.setProperty('--x', clamp(x / w, 1))
    sheet.style.setProperty('--y', clamp(y / h, 1))
  }
  let drag
  grip.onpointerdown = (e) => {
    if (e.button || drag) return
    drag = { id: e.pointerId, x: e.clientX - sheet.offsetLeft, y: e.clientY - sheet.offsetTop }
    grip.setPointerCapture(e.pointerId)
  }
  grip.onpointermove = (e) => {
    if (drag?.id === e.pointerId) position(e.clientX - drag.x, e.clientY - drag.y)
  }
  grip.onlostpointercapture = () => (drag = null)
  grip.onkeydown = (e) => {
    const delta = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[
      e.key
    ]
    if (!delta) return
    e.preventDefault()
    e.stopPropagation()
    position(sheet.offsetLeft + delta[0], sheet.offsetTop + delta[1])
  }
}

async function reference(context, file) {
  if (!file) return
  const image = new Image()
  image.alt = file.name
  image.draggable = false
  const url = URL.createObjectURL(file)
  try {
    image.src = url
    await image.decode()
  } catch {
    context.notify('사진을 읽을 수 없어요. PNG, JPG 또는 WebP 사진을 골라 주세요.')
    return
  } finally {
    URL.revokeObjectURL(url)
  }
  const viewport = document.createElement('div')
  viewport.className = 'studio-photo'
  viewport.append(image)
  let scale = 1,
    x = 0,
    y = 0,
    drag
  const reset = document.createElement('button')
  reset.title = '참고 사진 맞춤'
  reset.setAttribute('aria-label', reset.title)
  reset.onclick = () => zoom(1)
  const minus = button('참고 사진 축소', 'Minus', () => zoom(scale / 1.4))
  const plus = button('참고 사진 확대', 'Plus', () => zoom(scale * 1.4))
  function zoom(next) {
    scale = Math.max(1, Math.min(next, 8))
    const w = viewport.clientWidth,
      h = viewport.clientHeight
    const ratio = Math.min(w / image.naturalWidth, h / image.naturalHeight) * scale
    const limitX = Math.max(0, (image.naturalWidth * ratio - w) / 2)
    const limitY = Math.max(0, (image.naturalHeight * ratio - h) / 2)
    x = Math.min(limitX, Math.max(-limitX, x))
    y = Math.min(limitY, Math.max(-limitY, y))
    image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
    image.style.cursor = scale > 1 ? 'grab' : 'zoom-in'
    minus.disabled = scale === 1
    plus.disabled = scale === 8
    reset.textContent = Math.round(scale * 100) + '%'
  }
  viewport.onwheel = (e) => {
    e.preventDefault()
    zoom(scale * Math.exp(-e.deltaY * 0.002))
  }
  viewport.onpointerdown = (e) => {
    if (e.button || drag) return
    drag = { id: e.pointerId, x: e.clientX - x, y: e.clientY - y }
    viewport.setPointerCapture(e.pointerId)
  }
  viewport.onpointermove = (e) => {
    if (e.pointerId !== drag?.id) return
    x = e.clientX - drag.x
    y = e.clientY - drag.y
    zoom(scale)
  }
  viewport.onpointerup = () => {
    if (scale === 1) zoom(2)
  }
  viewport.onlostpointercapture = () => (drag = null)
  floatingSheet(context, 'studio-reference', '참고 사진', [minus, reset, plus], viewport)
  zoom(1)
}

function practice(context) {
  const existing = document.querySelector('.studio-practice')
  if (existing) {
    context.close()
    existing.querySelector('[aria-expanded=false]')?.click()
    existing.querySelector('.studio-grip').focus()
    return
  }
  const canvas = document.createElement('canvas')
  canvas.width = 560
  canvas.height = 320
  canvas.setAttribute('aria-label', '붓 연습지')
  let engine = createStudioEngine(canvas)
  let stroke
  const clear = button('연습지 비우기', 'RotateCcw', () => {
    if (stroke) return
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
    engine = createStudioEngine(canvas)
  })
  clear.append('비우기')
  function point(e) {
    const box = canvas.getBoundingClientRect()
    return {
      x: ((e.clientX - box.left) * canvas.width) / box.width,
      y: ((e.clientY - box.top) * canvas.height) / box.height,
      p: e.pointerType === 'pen' ? e.pressure : null,
      time: e.timeStamp,
    }
  }
  canvas.onpointerdown = (e) => {
    if (e.button || stroke) return
    const { wash } = context.state
    if (['tape', 'peel'].includes(wash.tip))
      return context.notify('연습지에서는 그리기 도구를 골라 주세요.')
    canvas.setPointerCapture(e.pointerId)
    stroke = { id: e.pointerId, last: point(e) }
    sound.start(wash.medium)
    engine.begin({ ...wash, seed: crypto.getRandomValues(new Uint32Array(1))[0] }, stroke.last)
  }
  function move(e) {
    if (e.pointerId !== stroke?.id) return
    const p = point(e)
    const { x, y, time } = stroke.last
    const distance = Math.hypot(x - p.x, y - p.y)
    if (distance < 0.3) return
    sound.move(distance / Math.max(1, p.time - time))
    engine.move(p)
    stroke.last = p
  }
  canvas.onpointermove = move
  canvas.onpointerup = (e) => {
    if (e.pointerId !== stroke?.id) return
    move(e)
    engine.end()
    sound.end()
    stroke = null
  }
  canvas.onlostpointercapture = (e) => {
    if (e.pointerId !== stroke?.id) return
    engine.cancel()
    sound.end()
    stroke = null
  }
  floatingSheet(context, 'studio-practice', '연습지', [clear], canvas)
}

const frames = { oak: '원목', black: '검정', brass: '황동', white: '흰색', bare: '없음' }

async function exhibit({ state, dialog }) {
  const doc = withoutWorkOnlyPhotos(state.doc)
  dialog(
    '전시 보기',
    `<section class="studio-exhibit" data-frame="oak">
    <div class="exhibit-wall"><div class="exhibit-frame" hidden>
      <canvas aria-label="전시 작품"></canvas>
    </div><span role="status">작품을 준비하고 있어요.</span></div>
    <div class="exhibit-caption"></div>
    <div class="exhibit-choices" role="group" aria-label="액자">
    ${Object.entries(frames)
      .map(
        ([id, label]) =>
          `<button aria-pressed="${id === 'oak'}" data-frame="${id}"><i></i>${label}</button>`,
      )
      .join('')}
    </div></section>`,
  )
  const gallery = document.querySelector('#modal .studio-exhibit')
  const modal = gallery.closest('dialog')
  modal.addEventListener('close', () => gallery.remove(), { once: true })
  const message = gallery.querySelector('[role=status]')
  const frame = gallery.querySelector('.exhibit-frame')
  const buttons = gallery.querySelectorAll('button')
  gallery.querySelector('.exhibit-caption').textContent = doc.name
  for (const button of buttons)
    button.onclick = () => {
      gallery.dataset.frame = button.dataset.frame
      for (const choice of buttons) choice.setAttribute('aria-pressed', choice === button)
    }
  try {
    const images = visiblePaintLayers(doc.layers).flatMap((l) => l.items.filter((i) => i.raster))
    await Promise.all(pendingImages(images))
    if (!gallery.isConnected || !modal.open) return
    if (images.some((i) => rasterImage(i).failed)) throw Error()
    const s = Math.min(3, 2400 / Math.max(doc.width, doc.height))
    render(doc, frame.querySelector('canvas'), { s })
    frame.style.setProperty('--ratio', doc.width / doc.height)
    frame.hidden = false
    message.remove()
  } catch {
    message.textContent = '작품을 표시할 수 없어요. 그림의 사진과 크기를 확인해 주세요.'
  }
}

export function extrasPanel(context, { cmd, $ }) {
  function choose() {
    const file = $('.studio-extras input')
    file.value = ''
    file.onchange = () => reference(context, file.files[0])
    file.click()
  }
  return `<div class="studio-extras">
    <input type="file" accept="image/png,image/jpeg,image/webp,image/avif" hidden aria-label="참고 사진 파일">
    ${cmd(icon('Images', 15) + '참고 사진', choose)}
    ${cmd(icon('FilePenLine', 15) + '연습지', () => practice(context))}
    ${cmd(icon('Monitor', 15) + '전시 보기', () => exhibit(context))}
  </div>`
}
