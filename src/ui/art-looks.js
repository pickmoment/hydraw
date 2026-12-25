import '../styles/art-looks.css'
import { looks } from '../effects/materials.js'
import { brushable, brushMask, lookFaces, lookPreview } from '../scene/art-looks.js'
import { bitmap, drawItem, path } from '../scene/canvas.js'
import { hit } from '../scene/hit-test.js'
import { render } from '../scene/render.js'
import { icon } from './icons.js'

const scopes = { all: '그림 전체', face: '면 선택', color: '같은 색', brush: '부분 붓' }
const hints = {
  all: '개별 면의 화풍 위에 전체 화풍을 더해요. 기본을 고르면 전체 효과만 사라져요.',
  face: '여러 면을 차례로 누르세요. 다시 누르면 선택이 풀려요.',
  color: '한 면을 누르면 밑색과 불투명도가 같은 면을 함께 선택하거나 해제해요.',
  brush: '재료나 그라데이션이 없는 불투명 단색 면에서 시작하세요. 한 획은 처음 닿은 면 안에만 남아요.',
}
const pressed = (button, value) => button.setAttribute('aria-pressed', String(value))
const describe = (style) =>
  looks[style.look].name +
  (style.look === 'plain' ? '' : ' ' + Math.round(100 * style.lookStrength) + '%')

// A consistent reference scene keeps each palette legible even with a blank page.
function sample(look) {
  const canvas = bitmap(1, { width: 108, height: 54 })
  const g = canvas.getContext('2d')
  for (const [fill, d] of [
    ['#fac497', 'M0 0H108V54H0Z'],
    ['#f85136', 'M90 18a14 14 0 1 1-28 0a14 14 0 1 1 28 0'],
    ['#826998', 'M0 30L40 7L76 32L108 18V54H0Z'],
    ['#fcf1c7', 'M23 17L40 7L54 17L42 14L38 18L36 14Z'],
    ['#2f9c9c', 'M0 32H108V54H0Z'],
    ['#ffdfa4', 'M63 35H87L69 38H91L64 41L74 38H61Z'],
    ['#223955', 'M0 16Q24 39 61 54H0ZM108 32L72 54H108Z'],
  ])
    drawItem(g, { fill, d }, { look, lookStrength: 0.92 })
  return canvas
}

function slider(id, name, min, max, value) {
  return `<div class="look-slider"><label for="${id}">${name}</label>
    <input type="range" id="${id}" min="${min}" max="${max}" value="${value}">
    <span></span></div>`
}
function markup(size) {
  return `<div class="art-looks">
    <div class="look-main">
      <div class="look-work">
        <div class="look-scopes" role="group" aria-label="적용 범위">
          ${Object.entries(scopes)
            .map(([key, label]) => `<button data-scope="${key}">${label}</button>`)
            .join('')}
        </div>
        <div class="look-area">
          <div class="look-paper">
            <canvas id="look-preview" aria-label="화풍 미리보기"></canvas>
            <canvas class="look-overlay" aria-hidden="true"></canvas>
          </div>
          <i class="look-tip" hidden></i>
        </div>
        <div class="look-tools">
          <button id="look-compare">${icon('ArrowLeftRight', 16)}<span>적용 전 보기</span></button>
          <button id="look-offset" title="누른 곳보다 56px 위를 조준해요">${icon('Focus', 16)}56px 조준</button>
          <button id="look-border" title="선택 테두리 표시" aria-label="선택 테두리 표시">${icon('Scan', 16)}</button>
          <button id="look-clear">선택 해제</button>
        </div>
      </div>
      <div class="look-controls">
        <div class="look-choices" role="group" aria-label="화풍"></div>
        ${slider('look-strength', '강도', 0, 100, 75)}
        ${slider('look-width', '붓 크기', 1, Math.max(2, Math.round(size / 2)), Math.max(1, Math.round(size / 10)))}
        <p class="small look-hint"></p>
      </div>
    </div>
    <footer>
      <p role="status" id="look-status"></p>
      <button class="soft" data-action="dismiss">취소</button>
      <button class="primary" id="look-apply">${icon('Check', 17)}적용</button>
    </footer>
  </div>`
}
function setRange(input, value, unit) {
  input.value = value
  input.nextElementSibling.textContent = value + unit
  input.style.setProperty('--p', ((value - input.min) / (input.max - input.min)) * 100 + '%')
}

export function openArtLooks({ state, modal, dialog, commit, update, notify, layerId }) {
  const doc = state.doc
  const { width, height } = doc
  const faces = lookFaces(doc, layerId)
  const selected = new Set(layerId ? faces.keys() : [])
  const masks = new Map()
  const size = Math.min(width, height)
  dialog('화풍 편집', markup(size))
  const root = modal.querySelector('.art-looks')
  const find = (selector) => root.querySelector(selector)
  const area = find('.look-area'),
    paper = find('.look-paper'),
    tip = find('.look-tip')
  const canvas = find('#look-preview'),
    overlay = find('.look-overlay')
  const g = overlay.getContext('2d')
  const status = find('#look-status'),
    apply = find('#look-apply'),
    clear = find('#look-clear')
  const strength = find('#look-strength'),
    brushSize = find('#look-width')
  const compare = find('#look-compare'),
    precision = find('#look-offset'),
    border = find('#look-border')
  const large = doc.layers.some((l) => l.items.length > 1000)
  const scale = (large ? 840 : 1280) / Math.max(width, height)
  overlay.width = Math.max(1, Math.round(scale * width))
  overlay.height = Math.max(1, Math.round(scale * height))

  let scope = layerId ? 'face' : 'all'
  let preselected = !!layerId
  let comparing = false,
    offset = false,
    outline = !layerId
  let style =
    doc.look && doc.look !== 'plain' && !layerId
      ? { look: doc.look, lookStrength: doc.lookStrength ?? 0.5 }
      : { look: 'storybook', lookStrength: 0.75 }
  let draft, frame, timer, active
  const contacts = new Set()
  const choices = find('.look-choices')
  for (const [look, { name }] of Object.entries(looks)) {
    const button = document.createElement('button')
    button.dataset.look = look
    button.append(sample(look), name)
    button.onclick = () => {
      style = { ...style, look }
      comparing = false
      refresh()
    }
    choices.append(button)
  }
  const local = () => scope !== 'all'
  const brush = () => scope === 'brush'
  const count = () => (brush() ? masks.size : selected.size)
  const summary = () =>
    (local() ? count().toLocaleString('ko-KR') + '개 면' : '그림 전체') + ' · ' + describe(style)
  function displayStatus() {
    status.textContent = comparing ? '적용 전' : summary()
    status.classList.remove('warning')
  }
  function warn(text) {
    status.textContent = text
    status.classList.add('warning')
  }
  function fit() {
    const room = area.clientHeight - 16 - (offset && local() ? 56 : 0)
    const ratio = Math.min((area.clientWidth - 16) / width, Math.max(1, room) / height)
    paper.style.width = Math.max(1, width * ratio) + 'px'
    paper.style.height = Math.max(1, height * ratio) + 'px'
    paper.style.translate = offset && local() ? '0 -28px' : ''
  }
  function drawOverlay() {
    g.resetTransform()
    g.clearRect(0, 0, overlay.width, overlay.height)
    if (!local() || comparing) return
    g.scale(overlay.width / width, overlay.height / height)
    if (brush()) {
      if (!active?.item) return
      const { item, points, diameter } = active
      g.save()
      const transform = g.getTransform()
      if (item.m) g.transform(...item.m)
      g.clip(path(item.d), item.rule)
      g.setTransform(transform)
      g.strokeStyle = '#5350e78a'
      g.lineCap = g.lineJoin = 'round'
      g.lineWidth = diameter
      g.beginPath()
      g.moveTo(points[0].x, points[0].y)
      for (const p of points) g.lineTo(p.x, p.y)
      g.stroke()
      g.restore()
    } else if (outline && selected.size) {
      const unit = width / Math.max(1, paper.clientWidth)
      for (const source of selected) {
        const { item } = faces.get(source)
        const transform = new DOMMatrix(item.m)
        if (source !== item) {
          g.save()
          const parent = new Path2D()
          parent.addPath(path(item.d), transform)
          g.clip(parent, item.rule)
        }
        const target = new Path2D()
        target.addPath(path(source.d), transform)
        g.lineWidth = 2.4 * unit
        g.strokeStyle = '#fff'
        g.stroke(target)
        g.setLineDash([4 * unit, 3 * unit])
        g.strokeStyle = '#3a32cc'
        g.lineWidth = 1.6 * unit
        g.stroke(target)
        g.setLineDash([])
        if (source !== item) g.restore()
      }
    }
  }
  function draw() {
    if (!modal.open || !root.isConnected) return
    draft = lookPreview(doc, style, scope, selected, masks)
    render(comparing ? doc : draft, canvas, { s: scale })
    drawOverlay()
    apply.disabled = comparing || draft === doc
    canvas.removeAttribute('aria-busy')
  }
  function refresh(sliding = false) {
    resetPointer()
    for (const b of find('.look-scopes').children) pressed(b, scope === b.dataset.scope)
    for (const b of choices.children) pressed(b, style.look === b.dataset.look)
    setRange(strength, Math.round(style.lookStrength * 100), '%')
    strength.disabled = style.look === 'plain'
    if (strength.disabled) strength.nextElementSibling.textContent = '없음'
    brushSize.parentElement.hidden = !brush()
    setRange(brushSize, +brushSize.value, 'px')
    pressed(compare, comparing)
    compare.querySelector('span').textContent = comparing ? '미리보기로' : '적용 전 보기'
    pressed(precision, offset)
    pressed(border, outline)
    clear.hidden = precision.hidden = !local()
    border.hidden = !local() || brush()
    clear.textContent = brush() ? '붓질 지우기' : '선택 해제'
    clear.disabled = !count()
    area.classList.toggle('picking', local() && !comparing)
    let hint = hints[scope]
    if (local()) {
      if (!faces.size) hint = '편집할 면이 없어요. 숨김과 잠금을 해제하고 색 면을 확인해 주세요.'
      else if (layerId && !brush() && selected.size === faces.size)
        hint = '추가한 레이어 전체를 선택했어요. 일부만 바꾸려면 선택 해제 후 면을 누르세요.'
      else if (layerId) hint = '추가한 레이어에서만 선택해요. ' + hint
      if (doc.look && doc.look !== 'plain')
        hint += ' 전체 화풍 ‘' + looks[doc.look].name + '’은 유지돼요.'
    }
    find('.look-hint').textContent = hint
    displayStatus()
    fit()
    // Coalesce slider input. Never apply a stale frame, even for 10k shapes.
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    apply.disabled = true
    canvas.setAttribute('aria-busy', 'true')
    const queue = () => {
      frame = requestAnimationFrame(draw)
    }
    if (large && sliding) timer = setTimeout(queue, 100)
    else queue()
  }
  for (const b of find('.look-scopes').children)
    b.onclick = () => {
      if (scope !== b.dataset.scope && preselected) {
        preselected = false
        selected.clear()
        outline = true
      }
      scope = b.dataset.scope
      comparing = false
      refresh()
    }
  strength.oninput = () => {
    style = { ...style, lookStrength: +strength.value / 100 }
    comparing = false
    refresh(true)
  }
  brushSize.oninput = () => setRange(brushSize, +brushSize.value, 'px')
  precision.onclick = () => {
    offset = !offset
    comparing = false
    refresh()
  }
  border.onclick = () => {
    outline = !outline
    comparing = false
    refresh()
  }
  compare.onclick = () => {
    comparing = !comparing
    refresh()
  }
  clear.onclick = () => {
    preselected = false
    if (brush()) masks.clear()
    else selected.clear()
    comparing = false
    outline = true
    refresh()
  }
  apply.onclick = () => {
    if (apply.disabled || state.doc !== doc || !modal.open || !root.isConnected) return
    if (scope === 'all') {
      if (draft.look === undefined) {
        delete doc.look
        delete doc.lookStrength
      } else Object.assign(doc, style)
    } else {
      doc.layers.forEach((l, i) => {
        if (l !== draft.layers[i]) l.items = draft.layers[i].items
      })
    }
    modal.close()
    commit()
    update()
    notify(summary() + ' 적용 완료')
  }

  function point(e) {
    const rect = paper.getBoundingClientRect()
    const y = e.clientY - (offset ? 56 : 0)
    const p = {
      x: ((e.clientX - rect.left) * width) / rect.width,
      y: ((y - rect.top) * height) / rect.height,
    }
    const box = area.getBoundingClientRect()
    tip.hidden = p.x < 0 || p.y < 0 || p.x >= width || p.y >= height
    tip.style.left = e.clientX - box.left + 'px'
    tip.style.top = y - box.top + 'px'
    tip.style.width = tip.style.height = (brush() ? (+brushSize.value * rect.width) / width : 18) + 'px'
    return p
  }
  function pick(p) {
    if (tip.hidden) return warn('그림 밖이에요.')
    const target = hit(doc, p, layerId, true, 0)
    if (!target || target.paint.stroke) return warn('그림 안의 색 면을 눌러 주세요.')
    if (target.l.locked) return warn('잠긴 레이어예요.')
    const { i, paint } = target
    const source = paint.index == null ? i : i.patches[paint.index]
    if (!faces.has(source)) return warn('이 면은 개별 편집할 수 없어요.')
    return source
  }
  function toggle(p) {
    const source = pick(p)
    if (!source) return
    if (preselected) outline = true
    preselected = false
    const group = scope === 'color' ? faces.get(source).group : [source]
    const removing = group.every((s) => selected.has(s))
    for (const s of group) {
      if (removing) selected.delete(s)
      else selected.add(s)
    }
    refresh()
  }
  function finishBrush(stroke) {
    const { item, points, diameter } = stroke
    let d
    try {
      d = brushMask(item, points, diameter, masks.get(item))
    } catch {
      // Degenerate geometry must not discard the last valid brush selection.
    }
    if (!d) return warn('붓질을 합치지 못했어요. 더 짧게 그려 보세요.')
    masks.set(item, d)
    refresh()
  }
  function resetPointer() {
    tip.hidden = true
    const drawing = active?.item
    active = null
    if (drawing) drawOverlay()
  }
  function cancel() {
    contacts.clear()
    resetPointer()
  }
  area.oncontextmenu = (e) => e.preventDefault()
  area.onpointerdown = (e) => {
    if (e.button !== 0 || !local() || comparing) return
    contacts.add(e.pointerId)
    area.setPointerCapture(e.pointerId)
    if (contacts.size > 1) return resetPointer()
    displayStatus()
    const p = point(e)
    if (!brush()) {
      active = { id: e.pointerId }
      return
    }
    const source = pick(p)
    if (!source) return
    const { item } = faces.get(source)
    if (!brushable(item)) return warn('불투명한 단색 면에서만 붓을 쓸 수 있어요.')
    active = { id: e.pointerId, item, points: [p], diameter: +brushSize.value }
    drawOverlay()
  }
  area.onpointermove = (e) => {
    if (!local() || comparing) return
    if (active?.id !== e.pointerId) {
      if (contacts.size === 0 && e.pointerType === 'mouse') point(e)
      return
    }
    const p = point(e)
    if (active.item) {
      active.points.push(p)
      drawOverlay()
    }
  }
  area.onpointerleave = () => {
    if (!active) tip.hidden = true
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    area.addEventListener(type, (e) => {
      contacts.delete(e.pointerId)
      if (active?.id === e.pointerId && type === 'pointerup') {
        const p = point(e)
        if (active.item) {
          active.points.push(p)
          finishBrush(active)
        } else toggle(p)
      }
      if (!contacts.size || active?.id === e.pointerId) resetPointer()
    })
  const resize = new ResizeObserver(() => {
    cancel()
    fit()
    drawOverlay()
  })
  resize.observe(area)
  window.addEventListener('blur', cancel)
  modal.addEventListener('close', function cleanup() {
    // The import dialog may have queued a close before opening this editor.
    if (modal.open && root.isConnected) return
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    resize.disconnect()
    window.removeEventListener('blur', cancel)
    modal.removeEventListener('close', cleanup)
    root.remove()
  })
  refresh()
  if (choices.scrollWidth > choices.clientWidth)
    choices.querySelector('[aria-pressed=true]').scrollIntoView({ block: 'nearest', inline: 'center' })
}
