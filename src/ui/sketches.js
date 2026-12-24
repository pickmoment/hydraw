import { illustrations, motifs, patternTemplates, findSketch } from '../artwork/sketches.js'
import { defaultSize, placement } from '../shared/dimensions.js'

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
      ]
    : [
        ['picture', '전체 도안'],
        ['pattern', '도형 패턴'],
      ]
  return `<section class="sketch-gallery" aria-label="밑그림 선 템플릿">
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
    <div class="gallery sketch-cards"></div>
    <p class="small empty-sketch" role="status" hidden>조건에 맞는 템플릿이 없어요. 다른 난이도를 골라 보세요.</p>
  </section>`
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
  let kind
  const scales = { parts: '.5', picture: '1', pattern: '1' }
  let size = doc ?? defaultSize
  function fit(next) {
    size = next
    // Show the motif itself at a legible size even when inserting a small copy.
    if (kind === 'parts') return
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
    const matches = (t) =>
      (!category.value || t.category === category.value) &&
      (!difficulty.value || t.level === difficulty.value)
    const items =
      kind === 'pattern'
        ? patternTemplates(Number(cols.value))
        : (kind === 'parts' ? motifs : illustrations).filter(matches)
    cards.classList.toggle('pattern-cards', kind === 'pattern')
    cards.classList.toggle('part-cards', kind === 'parts')
    cards.innerHTML = items.map((t) => card(t, !!doc)).join('')
    find('.empty-sketch').hidden = !!items.length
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
    category.hidden = kind === 'pattern'
    difficulty.hidden = kind !== 'picture'
    cols.closest('label').hidden = kind !== 'pattern'
    refresh()
  }
  for (const tab of tabs) tab.onclick = () => selectTab(tab)
  category.onchange = difficulty.onchange = cols.onchange = refresh
  if (zoom) zoom.onchange = () => fit(size)
  selectTab(tabs[0])
  return fit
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
