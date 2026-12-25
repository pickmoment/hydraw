import { parts } from '../artwork/sketches.js'
import { escape as esc } from '../shared/escape.js'
import {
  exportSketchElements,
  importSketchElements,
  listSketchElements,
  removeSketchElement,
  saveSketchElement,
} from '../storage/sketch-elements.js'
import { icon } from './icons.js'

// Offer varied starting points before the detailed lists of individual features.
const featured = ['ch-joy', 'ch-sitting-cat', 'w-sunflower', 'w-house', 'scene-camp', 'scene-harbor']
const tabs = { all: '전체', assemblies: '조합', recent: '최근', favorites: '즐겨찾기', mine: '내 부품' }
const checks = { repeat: '반복', mirror: '좌우 반전', pair: '한 쌍', snap: '스냅' }
const mobile = '(max-width: 899px), (max-height: 599px)'
const holdMs = 250
const preview = ({ size: { width, height }, dividers }) => {
  const pad = Math.max(width, height) * 0.09
  return `<svg class="part-preview" aria-hidden="true" viewBox="${-pad} ${-pad} ${width + pad * 2} ${height + pad * 2}"
    fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">
    ${dividers.map((d) => `<path d="${esc(d)}" vector-effect="non-scaling-stroke"/>`).join('')}
  </svg>`
}

function card(part, favorite, active) {
  const name = esc(part.name)
  const label = [part.category, part.section, part.name, part.tags].filter(Boolean).join(' · ')
  return `<div class="part-card${part.assembly ? ' composed' : ''}">
    <button data-part-id="${esc(part.id)}" aria-pressed="${active}" aria-label="${name} 배치" title="${esc(label)}">
      ${preview(part)}<span>${name}</span>
    </button>
    <button class="part-star" aria-pressed="${favorite}" aria-label="${name} 즐겨찾기" title="즐겨찾기">${icon('Star', 14)}</button>
    ${part.key ? `<button class="part-delete" aria-label="${name} 삭제" title="삭제">${icon('Trash2', 14)}</button>` : ''}
  </div>`
}

function libraryMarkup() {
  return `<div class="part-heading row">
      <h2 id="part-title">부품 보관함</h2><span class="part-count" role="status"></span>
      <button class="part-fold" aria-controls="part-browser" aria-expanded="true" aria-label="부품 목록 접기" title="목록 접기"><span>목록 펼치기</span>${icon('ChevronDown', 17)}</button>
      <button class="part-close" aria-label="부품 보관함 닫기" title="닫기">${icon('X', 18)}</button>
    </div>
    <div id="part-browser">
      <div class="part-filters">
        <input type="search" aria-label="부품 검색" placeholder="이름, 분류, 태그 검색" autocomplete="off">
        <div role="group" aria-label="부품 목록" class="part-tabs">
          ${Object.entries(tabs)
            .map(([key, label]) => `<button data-tab="${key}">${label}</button>`)
            .join('')}
        </div>
        <div class="part-classify row">
          <select aria-label="카테고리"></select><select aria-label="세부 분류"></select>
        </div>
        <div class="part-transfer row" hidden>
          <input type="file" accept=".json,application/json" hidden>
          <button class="soft part-import" title="JSON 파일에서 내 부품 가져오기">${icon('Upload', 15)}가져오기</button>
          <button class="soft part-export" title="내 부품을 JSON 파일로 저장">${icon('Download', 15)}내보내기</button>
        </div>
      </div>
      <div class="part-results">
        <div class="part-grid"></div>
        <p class="part-empty small" role="status"></p>
      </div>
    </div>
    <div class="part-settings">
      <div class="part-checks">
        ${Object.entries(checks)
          .map(
            ([key, label]) =>
              `<label><input type="checkbox" name="${key}" ${key === 'snap' ? 'checked' : ''}>${label}</label>`,
          )
          .join('')}
      </div>
      <div class="part-sizes row">
        <label>크기<select name="scale" aria-label="배치 크기">
          ${[25, 50, 75, 100, 125, 150, 200].map((n) => `<option value="${n / 100}" ${n === 100 ? 'selected' : ''}>${n}%</option>`).join('')}
        </select></label>
        <label hidden>쌍 간격<input type="range" name="spacing" min="0" max="200" step="5" value="50" aria-label="쌍 간격"><output></output></label>
      </div>
      <div class="part-actions row">
        <button class="soft" data-action="saveSketchElement" title="선택한 밑그림 선을 내 부품에 저장">${icon('Save', 15)}내 부품에 저장</button>
        <button class="soft part-replace" title="선택한 밑그림을 고른 부품으로 교체">${icon('ArrowLeftRight', 15)}선택 교체</button>
      </div>
      <div class="part-instruction row">
        <p class="small" role="status"></p>
        <button class="part-cancel" hidden>배치 취소</button>
      </div>
      <p role="alert" class="part-error"></p>
    </div>`
}

function readIds(key) {
  try {
    const ids = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(ids)) return ids.filter((id) => typeof id === 'string')
  } catch {}
  return []
}

function downloadParts() {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([exportSketchElements()], { type: 'application/json' }))
  link.download = 'Hydraw-내-부품.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export function createPartLibrary(
  { state, modal, dialog },
  { arm, cancel, drop, replace, dragPreview },
) {
  const panel = document.createElement('aside')
  panel.id = 'part-library'
  panel.setAttribute('aria-labelledby', 'part-title')
  panel.hidden = true
  panel.innerHTML = libraryMarkup()
  document.body.append(panel)
  const find = (selector) => panel.querySelector(selector)
  const grid = find('.part-grid'),
    empty = find('.part-empty')
  const search = find('[type=search]'),
    category = find('select'),
    section = find('.part-classify select:last-child')
  const browser = find('#part-browser'),
    fold = find('.part-fold')
  const error = find('[role=alert]'),
    hint = find('.part-instruction p')
  const stop = find('.part-cancel'),
    swap = find('.part-replace'),
    save = find('[data-action=saveSketchElement]')
  const inputs = Object.fromEntries(
    [...panel.querySelectorAll('[name]')].map((field) => [field.name, field]),
  )
  const prefs = { favorites: readIds('hydraw-part-favorites'), recent: readIds('hydraw-part-recent') }
  let tab = 'all',
    active = null,
    personal = [],
    byId = new Map()

  function remember(key, ids) {
    prefs[key] = ids
    try {
      localStorage.setItem('hydraw-part-' + key, JSON.stringify(ids))
    } catch {
      error.textContent = '최근 목록과 즐겨찾기는 이번에만 유지돼요.'
    }
  }

  function load() {
    try {
      personal = listSketchElements().map((part) => ({
        ...part,
        id: 'personal-' + part.key,
        section: '내 부품',
      }))
    } catch {
      personal = []
      error.textContent = '이 브라우저에서 내 부품을 읽을 수 없어요.'
    }
    byId = new Map([...parts, ...personal].map((p) => [p.id, p]))
    find('.part-export').disabled = !personal.length
  }

  function choices(field, label, values) {
    const before = field.value
    field.innerHTML =
      `<option value="">${label}</option>` +
      [...new Set(values)]
        .filter(Boolean)
        .map((value) => `<option value="${esc(value)}">${esc(value)}</option>`)
        .join('')
    if (values.includes(before)) field.value = before
  }

  function render(reset = false) {
    let items =
      tab === 'mine'
        ? personal
        : tab === 'assemblies'
          ? parts.filter((p) => p.assembly?.length)
          : tab === 'all'
            ? [...byId.values()]
            : prefs[tab].map((id) => byId.get(id)).filter(Boolean)
    const initial = items.length
    choices(
      category,
      '전체 카테고리',
      items.map((p) => p.category),
    )
    if (category.value) items = items.filter((p) => p.category === category.value)
    choices(
      section,
      '전체 세부 분류',
      items.map((p) => p.section),
    )
    section.hidden = tab === 'mine'
    if (section.value) items = items.filter((p) => p.section === section.value)
    const terms = search.value.trim().toLowerCase().normalize().split(/\s+/)
    items = items.filter((p) => {
      const text = [p.name, p.category, p.section, p.tags].join(' ').toLowerCase().normalize()
      return terms.every((term) => text.includes(term))
    })
    if (tab === 'all' && !category.value && !section.value && !terms[0]) {
      items = [
        ...featured.map((id) => byId.get(id)).filter(Boolean),
        ...items.filter((p) => !featured.includes(p.id)),
      ]
    }
    grid.classList.toggle('assemblies', tab === 'assemblies')
    find('.part-count').textContent = items.length + '개'
    grid.innerHTML = items
      .map((p) => card(p, prefs.favorites.includes(p.id), p.id === active?.id))
      .join('')
    if (reset) grid.parentElement.scrollTop = 0
    empty.hidden = !!items.length
    empty.textContent =
      (!initial &&
        {
          mine: '저장한 부품이 없어요. 밑그림 선을 선택한 뒤 ‘내 부품에 저장’을 눌러 보세요.',
          recent: '캔버스에 놓은 부품이 여기에 모여요.',
          favorites: '자주 쓰는 부품의 별을 눌러 보세요.',
        }[tab]) ||
      '일치하는 부품이 없어요. 검색어나 분류를 바꿔 보세요.'
  }

  function selectTab(next) {
    tab = next
    for (const button of panel.querySelectorAll('[data-tab]'))
      button.setAttribute('aria-pressed', button.dataset.tab === tab)
    find('.part-transfer').hidden = tab !== 'mine'
    category.value = section.value = search.value = ''
    render(true)
  }
  for (const button of panel.querySelectorAll('[data-tab]'))
    button.onclick = () => selectTab(button.dataset.tab)
  search.oninput = section.onchange = () => render(true)
  category.onchange = () => {
    section.value = ''
    render(true)
  }

  function collapse(value) {
    browser.hidden = value
    fold.setAttribute('aria-expanded', !value)
    fold.title = value ? '목록 펼치기' : '목록 접기'
    fold.setAttribute('aria-label', '부품 ' + fold.title)
  }
  fold.onclick = () => collapse(!browser.hidden)

  function options() {
    return {
      repeat: inputs.repeat.checked,
      mirror: inputs.mirror.checked,
      snap: inputs.snap.checked,
      pair: inputs.pair.checked,
      spacing: inputs.spacing.valueAsNumber / 100,
      scale: Number(inputs.scale.value),
    }
  }

  function refresh() {
    if (panel.hidden) return
    save.disabled = !state.dividerSelection.length
    swap.disabled = save.disabled || !active
  }
  function select(part) {
    active = part
    grid.querySelector('[data-part-id][aria-pressed=true]')?.setAttribute('aria-pressed', false)
    if (part)
      grid.querySelector(`[data-part-id="${CSS.escape(part.id)}"]`)?.setAttribute('aria-pressed', true)
    stop.hidden = !part
    hint.textContent = part
      ? `‘${part.name}’ 배치 위치를 누르세요.`
      : matchMedia('(pointer: coarse)').matches
        ? '부품을 고른 뒤 캔버스를 누르거나 길게 눌러 끌어 놓으세요.'
        : '부품을 끌어 놓거나 고른 뒤 캔버스를 누르세요.'
    refresh()
  }
  function disarm() {
    if (!active) return false
    cancel()
    select(null)
    collapse(false)
    return true
  }
  stop.onclick = disarm
  swap.onclick = () => replace(active, options())

  function updateOptions() {
    const slider = inputs.spacing
    slider.parentElement.hidden = !inputs.pair.checked
    slider.style.setProperty('--p', slider.value / 2 + '%')
    find('output').textContent = slider.value + '%'
    if (active) arm(active, options())
  }
  for (const field of Object.values(inputs)) field.oninput = updateOptions
  updateOptions()

  function confirmDelete(part, button) {
    dialog(
      '내 부품 삭제',
      `<div class="stack part-confirm">
      <p>내 부품에서 ‘${esc(part.name)}’을 삭제할까요?</p>
      <p role="alert" class="part-error"></p>
      <div class="row"><button class="soft" autofocus>취소</button><button class="soft danger">삭제</button></div>
    </div>`,
    )
    const [back, remove] = modal.querySelectorAll('.part-confirm button')
    back.onclick = () => {
      modal.close()
      button.focus()
    }
    remove.onclick = () => {
      try {
        removeSketchElement(part.key)
      } catch {
        modal.querySelector('.part-error').textContent = '저장한 부품을 삭제할 수 없어요.'
        return
      }
      modal.close()
      if (active?.id === part.id) disarm()
      for (const key of Object.keys(prefs))
        remember(
          key,
          prefs[key].filter((id) => id !== part.id),
        )
      load()
      render()
      find('[data-tab][aria-pressed=true]').focus()
    }
  }

  function showPersonal() {
    if (panel.hidden) return
    disarm()
    collapse(false)
    load()
    search.value = ''
    selectTab('mine')
  }
  modal.addEventListener('part-saved', showPersonal)
  const file = find('[type=file]')
  find('.part-import').onclick = () => file.click()
  file.onchange = async () => {
    const [source] = file.files
    file.value = ''
    if (!source) return
    try {
      const n = importSketchElements(await source.text())
      showPersonal()
      hint.textContent = n ? `내 부품 ${n}개를 가져왔어요.` : '새로 가져올 부품이 없어요.'
      error.textContent = ''
    } catch (e) {
      error.textContent =
        e.name === 'QuotaExceededError'
          ? '브라우저 저장 공간이 부족해요.'
          : '내 부품에서 내보낸 JSON 파일을 선택하세요.'
    }
  }
  find('.part-export').onclick = () => {
    try {
      downloadParts()
      error.textContent = ''
    } catch {
      error.textContent = '내 부품을 내보내지 못했어요.'
    }
  }

  let ignoreClick = false
  grid.onclick = (e) => {
    if (ignoreClick) return
    const button = e.target.closest('button')
    if (!button) return
    const part = byId.get(button.parentElement.querySelector('[data-part-id]').dataset.partId)
    if (button.matches('.part-star')) {
      const add = !prefs.favorites.includes(part.id)
      remember(
        'favorites',
        add ? [part.id, ...prefs.favorites] : prefs.favorites.filter((id) => id !== part.id),
      )
      button.setAttribute('aria-pressed', add)
      if (tab === 'favorites') render()
    } else if (button.matches('.part-delete')) confirmDelete(part, button)
    else {
      select(part)
      arm(part, options())
      if (matchMedia(mobile).matches) collapse(true)
    }
  }

  // Pointer capture keeps dragging across the canvas independent of drawing
  // gestures. A tap (including keyboard activation) arms the normal placer.
  let drag
  grid.onpointerdown = (e) => {
    const button = e.target.closest('[data-part-id]')
    if (!button || !e.isPrimary || e.button !== 0 || drag) return
    button.setPointerCapture(e.pointerId)
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      part: byId.get(button.dataset.partId),
      start: performance.now(),
    }
  }
  // A quick swipe scrolls the list. Holding a card first lets a finger
  // drag vertically from the bottom sheet onto the canvas.
  grid.addEventListener(
    'touchmove',
    (e) => {
      if (drag && e.cancelable && performance.now() - drag.start >= holdMs) e.preventDefault()
    },
    { passive: false },
  )
  grid.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return
    if (!drag.ghost) {
      if (e.pointerType === 'touch' && performance.now() - drag.start < holdMs) return
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return
      drag.ghost = document.createElement('div')
      drag.ghost.className = 'part-ghost'
      drag.ghost.innerHTML = preview(drag.part)
      document.body.append(drag.ghost)
      panel.classList.add('part-dragging')
    }
    drag.ghost.hidden = dragPreview(drag.part, options(), e.clientX, e.clientY)
    drag.ghost.style.transform = `translate(${e.clientX}px,${e.clientY}px)`
  }
  function endDrag(e) {
    if (!drag || (e && drag.id !== e.pointerId)) return
    const { ghost, part } = drag
    drag = null
    if (!ghost) return
    dragPreview(null)
    ghost.remove()
    try {
      if (e?.type !== 'pointerup') return
      ignoreClick = true
      setTimeout(() => {
        ignoreClick = false
      }, 0)
      drop(part, options(), e.clientX, e.clientY)
    } finally {
      panel.classList.remove('part-dragging')
    }
  }
  grid.onpointerup = grid.onpointercancel = grid.onlostpointercapture = endDrag

  function open() {
    collapse(false)
    if (!panel.hidden) return
    panel.hidden = false
    error.textContent = ''
    load()
    selectTab(tab)
    select(null)
    if (document.activeElement.matches('button:focus-visible')) search.focus()
  }
  function close() {
    endDrag()
    disarm()
    panel.hidden = true
    document.querySelector('#art').focus({ preventScroll: true })
  }
  find('.part-close').onclick = close
  function placed(part) {
    remember('recent', [part.id, ...prefs.recent.filter((id) => id !== part.id)].slice(0, 30))
    select(inputs.repeat.checked ? part : null)
    if (matchMedia(mobile).matches) {
      collapse(true)
      if (!active) hint.textContent = `‘${part.name}’ 배치 완료`
    }
    if (tab === 'recent') render()
  }
  return { open, close, refresh, placed, cancel: disarm, isOpen: () => !panel.hidden }
}

export function showSaveSketchElement({ modal, dialog, notify }, sketch) {
  dialog(
    '내 부품에 저장',
    `<form class="stack part-save">
      <div class="row">${preview(sketch)}<p class="small">선택한 밑그림 선 ${sketch.dividers.length}개를 이 브라우저에 저장해요.</p></div>
      <label>부품 이름<input required maxlength="60" name="partName" autofocus></label>
      <label>카테고리<input maxlength="40" name="category" placeholder="미분류" list="part-categories"></label>
      <datalist id="part-categories">${[...new Set(parts.map((p) => p.category))].map((name) => `<option value="${esc(name)}">`).join('')}</datalist>
      <label>태그<input maxlength="160" name="tags" placeholder="띄어쓰기로 구분하세요"></label>
      <p role="alert" class="part-error"></p>
      <div class="row"><button type="button" class="soft" data-action="dismiss">취소</button><button class="primary grow" type="submit">저장</button></div>
    </form>`,
  )
  const form = modal.querySelector('form')
  const { partName, category, tags } = form.elements
  partName.oninput = () => partName.setCustomValidity('')
  form.onsubmit = (e) => {
    e.preventDefault()
    const name = partName.value.trim()
    if (!name) {
      partName.setCustomValidity('부품 이름을 입력하세요.')
      partName.reportValidity()
      return
    }
    try {
      saveSketchElement(name, {
        ...sketch,
        category: category.value.trim() || '미분류',
        tags: tags.value.trim(),
      })
    } catch {
      form.querySelector('[role="alert"]').textContent =
        '저장할 수 없어요. 밑그림 선과 브라우저 저장 공간을 확인해 주세요.'
      return
    }
    modal.close()
    modal.dispatchEvent(new Event('part-saved'))
    notify('내 부품에 저장했어요.')
  }
}
