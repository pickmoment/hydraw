import { illustrations, motifs, patternTemplates, findSketch } from '../artwork/sketches.js'
import { defaultSize, placement } from '../shared/dimensions.js'
import { escape as esc } from '../shared/escape.js'
import {
  listSketchElements,
  removeSketchElement,
  saveSketchElement,
} from '../storage/sketch-elements.js'
import { icon } from './icons.js'

// Both views are drawn from the bundled artwork. No preview paint is added to the project.
function example(sketch) {
  return sketch.example.map(({ d, fill }) => `<path d="${d}" fill="${fill}"/>`).join('')
}

export function sketchGallery(insert = false) {
  const tabs = insert
    ? [
        ['parts', '요소'],
        ['picture', '전체 도안'],
        ['pattern', '도형 패턴'],
        ['library', '내 요소'],
      ]
    : [
        ['picture', '전체 도안'],
        ['pattern', '도형 패턴'],
      ]
  return `<section class="sketch-gallery" aria-label="밑그림 템플릿">
    <div class="line sketch-options">
      <p class="small">${insert ? '선을 추가한 뒤 위치와 크기를 조절하세요.' : '도안을 고르면 새 그림에서 바로 색칠할 수 있어요.'}</p>
      <div class="row">
        <label class="row"><input type="checkbox" id="showExample" checked>완성 예시</label>
        ${insert ? '' : '<label class="row"><input type="checkbox" id="suggestedPalette" checked>추천 팔레트</label>'}
      </div>
    </div>
    <div class="segment sketch-tabs" role="group" aria-label="템플릿 종류">
      ${tabs.map(([id, label], i) => `<button type="button" data-kind="${id}" class="${i ? '' : 'active'}" aria-pressed="${!i}">${label}</button>`).join('')}
    </div>
    <div class="sketch-filters">
      <select aria-label="템플릿 주제" id="sketchCategory"></select>
      <select aria-label="템플릿 난이도" id="sketchDifficulty"><option value="">모든 난이도</option><option>입문</option><option>초급</option><option>중급</option><option>고급</option></select>
      <label class="row" hidden>가로 칸 수<select id="patternCols">${Array.from({ length: 8 }, (_, i) => `<option ${i === 3 ? 'selected' : ''}>${i + 3}</option>`).join('')}</select></label>
      ${insert ? '<label class="row">추가 크기<select id="sketchSize"><option value="1">100%</option><option value=".75">75%</option><option value=".5">50%</option><option value=".25">25%</option></select></label>' : ''}
    </div>
    ${
      insert
        ? `<div class="sketch-element-confirm stack" role="group" aria-labelledby="sketch-element-confirm-label" hidden>
      <p id="sketch-element-confirm-label"></p>
      <div class="row"><button type="button" class="soft">취소</button><button type="button" class="soft danger">삭제</button></div>
    </div><p class="small sketch-element-error" role="alert"></p>`
        : ''
    }
    <div class="gallery sketch-cards"></div>
    <p class="small empty-sketch" role="status" hidden>조건에 맞는 템플릿이 없어요. 다른 난이도를 골라 보세요.</p>
  </section>`
}

function elementCard({ key, name, size, dividers }) {
  const label = esc(name)
  const safeKey = esc(key)
  const { width, height } = size
  const pad = Math.max(width, height) * 0.08
  return `<div class="sketch-element-card">
    <button data-action="insertSketchElement:${safeKey}" aria-label="${label} 추가" title="${label}">
      <span class="size-preview">
        <svg aria-hidden="true" viewBox="${-pad} ${-pad} ${width + 2 * pad} ${height + 2 * pad}">
          <g fill="none" stroke="#2977a2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            ${dividers.map((d) => `<path d="${esc(d)}" vector-effect="non-scaling-stroke"/>`).join('')}
          </g>
        </svg>
      </span>
      <span class="sketch-caption">${label}</span>
    </button>
    <button type="button" class="soft danger sketch-element-delete" data-remove-element="${safeKey}" aria-label="${label} 삭제" title="${label} 삭제">${icon('Trash2', 16)}</button>
  </div>`
}
function card(t, insert) {
  return `<button data-action="${insert ? 'insertSketch' : 'sketch'}:${t.id}">
    <span class="size-preview">
      <svg aria-hidden="true" viewBox="0 0 1200 900">
        <g class="example-paint">${example(t)}</g>
        <g class="example-lines" fill="none" stroke="#2977a2" stroke-width="8" stroke-linejoin="round">
          ${t.dividers.map((d) => `<path d="${d}"/>`).join('')}
        </g>
      </svg>
    </span>
    <span class="sketch-caption">${t.name}<small>${t.level ? t.level + ' · ' : ''}${t.example.length}면</small></span>
  </button>`
}

export function bindSketches(modal, doc) {
  const find = (selector) => modal.querySelector(selector)
  const category = find('#sketchCategory'),
    difficulty = find('#sketchDifficulty')
  const cols = find('#patternCols'),
    zoom = find('#sketchSize')
  const tabs = modal.querySelectorAll('.sketch-tabs button')
  const cards = find('.sketch-cards')
  const empty = find('.empty-sketch')
  const libraryError = find('.sketch-element-error')
  const confirm = find('.sketch-element-confirm')
  let entries = []
  let kind
  const scales = { parts: '.5', picture: '1', pattern: '1', library: '1' }
  let size = doc ?? defaultSize
  function fit(next) {
    size = next
    // Show each element at a legible size even when inserting a small copy.
    if (kind === 'parts' || kind === 'library') return
    const { scale } = placement(defaultSize, size)
    const ratio = scale * Number(zoom?.value ?? 1)
    const w = size.width / ratio,
      h = size.height / ratio
    for (const svg of modal.querySelectorAll('.sketch-gallery svg')) {
      svg.setAttribute(
        'viewBox',
        `${(defaultSize.width - w) / 2} ${(defaultSize.height - h) / 2} ${w} ${h}`,
      )
    }
  }
  function refresh() {
    if (confirm) confirm.hidden = true
    if (libraryError) libraryError.textContent = ''
    cards.classList.toggle('pattern-cards', kind === 'pattern')
    cards.classList.toggle('part-cards', kind === 'parts' || kind === 'library')
    if (kind === 'library') {
      try {
        entries = listSketchElements()
      } catch {
        entries = []
        libraryError.textContent = '저장한 요소를 읽을 수 없어요.'
      }
      cards.innerHTML = entries.map(elementCard).join('')
      empty.textContent = '저장한 요소가 없어요. 밑그림 선을 선택한 뒤 ‘내 요소에 저장’을 누르세요.'
      empty.hidden = !!entries.length || !!libraryError.textContent
      return
    }
    const matches = (t) =>
      (!category.value || t.category === category.value) &&
      (!difficulty.value || t.level === difficulty.value)
    const items =
      kind === 'pattern'
        ? patternTemplates(Number(cols.value))
        : (kind === 'parts' ? motifs : illustrations).filter(matches)
    cards.innerHTML = items.map((t) => card(t, !!doc)).join('')
    empty.textContent = '조건에 맞는 템플릿이 없어요. 다른 난이도를 골라 보세요.'
    empty.hidden = !!items.length
    if (find('#swapSize')?.disabled)
      for (const button of cards.querySelectorAll('button')) button.disabled = true
    fit(size)
  }
  function selectTab(tab) {
    if (kind === tab.dataset.kind) return
    if (zoom && kind) scales[kind] = zoom.value
    kind = tab.dataset.kind
    if (zoom) zoom.value = scales[kind]
    for (const button of tabs) {
      button.classList.toggle('active', button === tab)
      button.setAttribute('aria-pressed', String(button === tab))
    }
    const options = kind === 'parts' ? motifs : illustrations
    category.innerHTML =
      '<option value="">전체 주제</option>' +
      [...new Set(options.map((t) => t.category))].map((c) => `<option>${c}</option>`).join('')
    difficulty.value = ''
    category.hidden = kind === 'pattern' || kind === 'library'
    difficulty.hidden = kind !== 'picture'
    cols.closest('label').hidden = kind !== 'pattern'
    find('#showExample').closest('label').hidden = kind === 'library'
    refresh()
  }
  if (confirm) {
    const [cancel, remove] = confirm.querySelectorAll('button')
    cards.addEventListener('click', (e) => {
      const button = e.target.closest('button[data-remove-element]')
      const entry = button && entries.find(({ key }) => key === button.dataset.removeElement)
      if (!entry) return
      confirm.querySelector('p').textContent = `내 요소에서 ‘${entry.name}’을(를) 삭제할까요?`
      confirm.hidden = false
      libraryError.textContent = ''
      cancel.focus()
      cancel.onclick = () => {
        confirm.hidden = true
        button.focus()
      }
      remove.onclick = () => {
        try {
          removeSketchElement(entry.key)
        } catch {
          libraryError.textContent = '저장한 요소를 삭제할 수 없어요.'
          return
        }
        refresh()
        find('[data-kind="library"]').focus()
      }
    })
  }
  for (const tab of tabs) tab.onclick = () => selectTab(tab)
  category.onchange = difficulty.onchange = cols.onchange = refresh
  if (zoom) zoom.onchange = () => fit(size)
  selectTab(tabs[0])
  return fit
}

export function showSaveSketchElement({ modal, dialog, notify }, sketch) {
  dialog(
    '내 요소에 저장',
    `<form class="stack">
      <label>요소 이름<input required maxlength="60" autofocus></label>
      <p class="small">선택한 밑그림 선 ${sketch.dividers.length}개를 이 브라우저에 저장해요.</p>
      <p class="small sketch-element-error" role="alert"></p>
      <div class="row"><button type="button" class="soft" data-action="dismiss">취소</button><button class="primary grow" type="submit">저장</button></div>
    </form>`,
  )
  const form = modal.querySelector('form')
  const field = form.querySelector('input')
  field.oninput = () => field.setCustomValidity('')
  form.onsubmit = (e) => {
    e.preventDefault()
    const name = field.value.trim()
    if (!name) {
      field.setCustomValidity('요소 이름을 입력하세요.')
      field.reportValidity()
      return
    }
    try {
      saveSketchElement(name, sketch)
    } catch {
      form.querySelector('[role="alert"]').textContent =
        '요소를 저장할 수 없어요. 브라우저 저장 공간을 확인해 주세요.'
      return
    }
    modal.close()
    notify('밑그림 템플릿의 내 요소에 저장했어요.')
  }
}

export function sketchReference(id, controls) {
  const sketch = findSketch(id)
  if (!sketch) return ''
  const open = controls.$('.sketch-reference')?.open
  return `<details class="sketch-reference advanced-settings" ${open ? 'open' : ''}>
    <summary>완성 예시 · ${sketch.name}</summary>
    <svg viewBox="0 0 1200 900" role="img" aria-label="${sketch.name} 채색 예시">${example(sketch)}</svg>
    <div class="example-swatches">${sketch.palette.map((c) => `<button aria-label="예시 색상 ${c}" title="${c}" style="background:${c}" data-action="color:${c}"></button>`).join('')}</div>
  </details>`
}
