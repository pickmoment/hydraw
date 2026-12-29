import './timeline.css'
import { icon } from '../ui/icons.js'
import { escape as esc } from '../shared/escape.js'
import { maxFrames, rates } from './model.js'

function button(action, symbol, title, label = '') {
  return `<button data-timeline="${action}" title="${title}" aria-label="${title}">${icon(symbol, 17)}${label ? `<span>${label}</span>` : ''}</button>`
}

function controls() {
  return `<div class="tl-bar">
    ${button('previous', 'ArrowLeft', '이전 프레임')}
    ${button('play', 'Play', '애니메이션 재생')}
    ${button('next', 'ArrowRight', '다음 프레임')}
    <div class="tl-position">
      <input type="number" min="1" inputmode="numeric" title="프레임 번호를 입력해 이동" aria-label="현재 프레임">
      /
      <input type="number" min="1" max="${maxFrames}" inputmode="numeric" title="전체 프레임 수 변경 (1~${maxFrames})" aria-label="전체 프레임 수">
    </div>
    <select title="재생 속도 · 초당 프레임 수" aria-label="초당 프레임 수">
      ${rates.map((n) => `<option value="${n}">${n} fps</option>`).join('')}
    </select>
    ${button('loop', 'RotateCcw', '반복 재생', '반복')}
    <div class="tl-edits">
      ${button('onion', 'Layers', '어니언 스킨 · 앞뒤 프레임을 겹쳐 보기', '어니언 스킨')}
      ${button('blank', 'FilePlus2', '빈 셀 만들기 · 현재 칸에 셀이 있으면 다음 칸에 만들기', '빈 셀')}
      ${button('duplicate', 'Copy', '셀 복제 · 현재 그림을 다음 프레임으로 복사', '셀 복제')}
      ${button('motion', 'WandSparkles', '모션 · 레이어와 카메라 키프레임 편집', '모션')}
    </div>
    <button data-timeline="more" popovertarget="tl-more" title="프레임 편집 및 도움말" aria-label="프레임 편집 및 도움말">${icon('Ellipsis', 19)}<span>더보기</span></button>
    ${button('collapse', 'ChevronDown', '타임라인 접기')}
  </div>
  <div popover id="tl-more">
    ${button('insert', 'Plus', '모든 레이어의 그림을 유지한 채 다음에 한 프레임 삽입', '다음 프레임 삽입')}
    ${button('delete', 'Trash2', '모든 레이어에서 현재 프레임 삭제', '현재 프레임 삭제')}
    ${button('clear', 'Eraser', '현재 레이어의 셀을 제거하고 앞 그림 유지', '셀 제거 · 앞 그림 유지')}
    ${button('export', 'Download', '애니메이션 내보내기', '애니메이션 내보내기')}
    <p>레이어의 칸을 누르고 그림을 수정하면 새 셀이 생겨요. 다음 셀까지 같은 그림이 이어집니다.</p>
    <div><i class="tl-cel"></i>그림 셀 <i class="tl-key"></i>모션 키 · 눈금의 ◆는 카메라</div>
  </div>`
}

export function createTimeline(send, reflow) {
  const root = document.createElement('section')
  root.id = 'animation-timeline'
  root.setAttribute('aria-label', '애니메이션 타임라인')
  root.innerHTML = controls() + '<div class="tl-grid" id="tl-grid"></div>'
  document.body.classList.add('animation-mode')
  document.body.append(root)
  const grid = root.querySelector('.tl-grid')
  const more = root.querySelector('#tl-more')
  const [position, length] = root.querySelectorAll('input')
  const fps = root.querySelector('select')
  const control = (key) => root.querySelector(`[data-timeline="${key}"]`)
  const collapse = control('collapse')
  collapse.setAttribute('aria-expanded', 'true')
  collapse.setAttribute('aria-controls', grid.id)
  let current,
    structure,
    motionKeys,
    thumbnails = false,
    scheduled
  let painted = new WeakSet()
  function previews() {
    if (!thumbnails || grid.hidden || scheduled) return
    scheduled = requestAnimationFrame(() => {
      scheduled = null
      if (!thumbnails || grid.hidden) return
      const ruler = grid.firstElementChild.lastElementChild
      const cell = ruler.offsetWidth / current.count
      if (!cell) return
      const first = Math.max(0, Math.floor(grid.scrollLeft / cell) - 1)
      const end = Math.min(current.count, Math.ceil((grid.scrollLeft + grid.clientWidth) / cell) + 1)
      for (let i = first; i < end; i++) {
        const tick = ruler.children[i]
        if (painted.has(tick)) continue
        if (!tick.firstElementChild) tick.prepend(document.createElement('canvas'))
        current.thumbnail(tick.firstElementChild, i)
        painted.add(tick)
      }
    })
  }
  grid.onscroll = previews
  let dragStart
  const handle = root.querySelector('.tl-bar')
  handle.addEventListener(
    'touchstart',
    (e) => {
      dragStart =
        e.touches.length === 1 && !e.target.closest('input,select') ? e.touches[0].clientY : null
    },
    { passive: true },
  )
  handle.addEventListener(
    'touchend',
    (e) => {
      if (dragStart == null) return
      const diff = e.changedTouches[0].clientY - dragStart
      if (grid.hidden ? diff < -28 : diff > 28) collapse.click()
    },
    { passive: true },
  )

  function seek(index, id) {
    index = Math.max(0, Math.min(current.count - 1, index))
    if (id && id !== current.layerId) send('layer', { id, index })
    else if (current.index !== index) send('seek', index)
  }

  root.onclick = (e) => {
    const action = e.target.closest('[data-timeline]')?.dataset.timeline
    if (!action || action === 'more') return
    if (action === 'thumbnails') {
      thumbnails = !thumbnails
      grid.classList.toggle('tl-thumbnails', thumbnails)
      control(action).setAttribute('aria-pressed', String(thumbnails))
      reveal()
      return
    }
    if (action === 'collapse') {
      grid.hidden = !grid.hidden
      collapse.setAttribute('aria-expanded', String(!grid.hidden))
      collapse.title = grid.hidden ? '타임라인 펼치기' : '타임라인 접기'
      collapse.setAttribute('aria-label', collapse.title)
      return
    }
    if (more.contains(e.target)) more.hidePopover()
    if (action === 'previous') seek(current.index - 1)
    else if (action === 'next') seek(current.index + 1)
    else send(action)
  }

  fps.onchange = () => send('fps', Number(fps.value))
  for (const input of [position, length]) {
    const reset = () => (input.value = input === position ? current.index + 1 : current.count)
    input.onfocus = () => input.select()
    input.onchange = () => {
      const n = input.valueAsNumber
      if (input.validity.valid && Number.isInteger(n)) {
        if (input === position) seek(n - 1)
        else if (n !== current.count) send('count', n)
      }
      reset()
    }
    input.onkeydown = (e) => {
      if (e.key === 'Escape') reset()
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.stopPropagation()
        input.blur()
      }
    }
  }

  function pick(e) {
    const row = e.target.closest('.tl-row')
    if (!row || !e.target.closest('.tl-track,button')) return
    const track = row.lastElementChild
    const bounds = track.getBoundingClientRect()
    const index = e.target.closest('button')
      ? current.index
      : Math.floor(((e.clientX - bounds.left) / bounds.width) * current.count)
    seek(index, row.dataset.layer)
  }
  grid.onclick = pick
  grid.onpointerdown = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !e.target.closest('.tl-track')) return
    grid.onpointermove = (move) => {
      if (move.buttons === 1 && move.target.closest('.tl-track')) pick(move)
    }
  }
  const stopScrub = () => {
    grid.onpointermove = null
  }
  grid.onpointerup = grid.onpointerleave = grid.onpointercancel = stopScrub
  grid.onkeydown = (e) => {
    const row = e.target.closest('.tl-row')
    if (!row) return
    const { index, count } = current
    const target = { Home: 0, End: count - 1, ArrowLeft: index - 1, ArrowRight: index + 1 }[e.key]
    if (target === undefined) return
    e.stopPropagation()
    e.preventDefault()
    seek(target, row.dataset.layer)
  }

  function reveal() {
    if (!current || grid.hidden || !grid.clientWidth) return
    previews()
    const tick = grid.querySelector('.tl-ruler .tl-track').children[current.index]
    const layer = grid.querySelector('.tl-current')
    const width = grid.clientWidth - grid.firstElementChild.firstElementChild.offsetWidth
    if (tick.offsetLeft < grid.scrollLeft) grid.scrollLeft = tick.offsetLeft
    else if (tick.offsetLeft + tick.offsetWidth > grid.scrollLeft + width)
      grid.scrollLeft = tick.offsetLeft + tick.offsetWidth - width
    if (layer) {
      const top = layer.offsetTop - grid.firstElementChild.offsetHeight
      if (top < grid.scrollTop) grid.scrollTop = top
      else if (layer.offsetTop + layer.offsetHeight > grid.scrollTop + grid.clientHeight)
        grid.scrollTop = layer.offsetTop + layer.offsetHeight - grid.clientHeight
    }
  }

  // Keep the ruler and rows mounted when scrubbing. Held frames need no DOM nodes.
  function render(view) {
    const { doc, count, index, layerId, tracks, motion } = view
    const moved = current?.index !== index || current?.layerId !== layerId
    const motionChanged = current?.motion !== motion
    if (current?.movie !== view.movie) painted = new WeakSet()
    if (motionChanged) {
      motionKeys = new Map(motion?.tracks?.map((t) => [t.id, t.keys.map((k) => k.index)]))
    }
    const keysFor = (id) => motionKeys.get(id) ?? []
    current = view
    const layers = [...doc.layers].reverse()
    const shape = JSON.stringify([count, layers.map((l) => [l.id, l.name, l.visible, l.locked])])
    const changed = structure !== shape
    if (changed) {
      structure = shape
      grid.style.setProperty('--frames', count)
      const ticks = Array.from({ length: count }, (_, i) => `<span>${i + 1}</span>`).join('')
      grid.innerHTML =
        `<div class="tl-row tl-ruler"><button data-timeline="thumbnails" aria-pressed="${thumbnails}" aria-label="프레임 썸네일" title="전체 재생 시간 · 프레임 썸네일 켜기/끄기">${icon('Images', 15)}<small></small></button>
        <div class="tl-track" tabindex="0" role="slider" aria-label="프레임 이동" aria-valuemin="1" aria-valuemax="${count}">${ticks}</div></div>` +
        layers
          .map(
            (l) => `<div class="tl-row" data-layer="${esc(l.id)}">
          <button title="${esc(l.name)} 레이어 선택${l.locked ? ' · 잠김' : ''}${l.visible ? '' : ' · 숨김'}">
            ${icon(l.locked ? 'Lock' : l.visible ? 'Layers' : 'EyeOff', 14)}<span>${esc(l.name)}</span>
          </button>
          <div class="tl-track" title="칸을 선택하고 그림을 수정하면 새 셀이 생겨요."></div>
        </div>`,
          )
          .join('')
    }
    const ruler = grid.firstElementChild
    ruler.querySelector('small').textContent = `${+(count / view.fps).toFixed(2)}초`
    ruler.lastElementChild.setAttribute('aria-valuenow', index + 1)
    grid.style.setProperty('--cursor', index)
    ruler.querySelector('.tl-now')?.classList.remove('tl-now')
    ruler.lastElementChild.children[index].classList.add('tl-now')
    if (changed || motionChanged) {
      for (const tick of ruler.querySelectorAll('.tl-camera')) tick.classList.remove('tl-camera')
      for (const i of keysFor('camera')) ruler.lastElementChild.children[i]?.classList.add('tl-camera')
    }
    for (const row of grid.querySelectorAll('[data-layer]')) {
      const id = row.dataset.layer
      row.classList.toggle('tl-current', id === layerId)
      row.firstElementChild.setAttribute('aria-pressed', String(id === layerId))
      const keys = keysFor(id).filter((i) => i < count)
      const cels = tracks[id] || []
      const markerKey = cels.join() + '/' + keys.join()
      const track = row.lastElementChild
      if (track.dataset.markers === markerKey) continue
      track.dataset.markers = markerKey
      track.innerHTML =
        cels
          .map((i, j) => {
            const end = cels[j + 1] ?? count
            const span = end === i + 1 ? end : `${i + 1}~${end}`
            return `<i class="tl-cel" style="--at:${i};--hold:${end - i - 1}" title="${span}프레임 · 그림 셀"></i>`
          })
          .join('') +
        keys
          .map((i) => `<i class="tl-key" style="--at:${i}" title="${i + 1}프레임 · 모션 키"></i>`)
          .join('')
    }
    fps.value = view.fps
    position.max = count
    if (document.activeElement !== position) position.value = index + 1
    if (document.activeElement !== length) length.value = count
    for (const key of ['loop', 'onion']) control(key).setAttribute('aria-pressed', String(view[key]))
    control('previous').disabled = !index
    control('next').disabled = index === count - 1
    control('insert').disabled = count >= maxFrames
    control('delete').disabled = count <= 1
    control('clear').disabled = !tracks[layerId]?.includes(index)
    if (changed || moved) reveal()
    else previews()
  }
  const resize = new ResizeObserver(() => {
    root.style.setProperty('--timeline-height', root.offsetHeight + 'px')
    reveal()
    reflow?.()
  })
  resize.observe(root)
  return {
    render,
    destroy() {
      resize.disconnect()
      cancelAnimationFrame(scheduled)
      root.remove()
      document.body.classList.remove('animation-mode')
    },
  }
}
