import { defaultSize, validSize, maxSide, sameSize } from '../shared/dimensions.js'
import { icon } from './icons.js'

const presets = [
  ['기본', defaultSize.width, defaultSize.height],
  ['정사각형', 1080, 1080],
  ['세로', 1080, 1350],
  ['스토리', 1080, 1920],
  ['풀 HD', 1920, 1080],
  ['4K UHD', 3840, 2160],
  ['A4 · 300 dpi', 2480, 3508],
]

export function sizeFields({ width, height } = defaultSize) {
  const field = (id, label, value) => `<label>${label} (px)
    <input type="number" inputmode="numeric" required min="1" max="${maxSide}" step="1" id="${id}" value="${value}"></label>`
  return `<div class="size-fields">
    <label class="size-presets">그림 크기
      <select id="sizePreset"><option value="">직접 입력</option>
      ${presets.map(([name, w, h], i) => `<option value="${i}">${name} · ${w} × ${h}</option>`).join('')}</select>
    </label>
    ${field('canvasWidth', '가로', width)}
    <button type="button" class="soft" id="swapSize" title="가로·세로 바꾸기" aria-label="가로·세로 바꾸기">${icon('ArrowLeftRight', 17)}</button>
    ${field('canvasHeight', '세로', height)}
  </div>
  <div class="line size-hint">
    <label class="row"><input type="checkbox" id="lockSize">비율 고정</label>
    <span role="status">각 변 1~${maxSide} px</span>
  </div>`
}

export function readSize(modal) {
  const width = modal.querySelector('#canvasWidth').valueAsNumber
  const height = modal.querySelector('#canvasHeight').valueAsNumber
  return validSize({ width, height }) ? { width, height } : null
}

export function bindSize(modal, preview) {
  const find = (q) => modal.querySelector(q)
  const w = find('#canvasWidth'),
    h = find('#canvasHeight')
  const preset = find('#sizePreset'),
    lock = find('#lockSize'),
    swap = find('#swapSize')
  const mode = find('#resizeMode')
  const status = find('.size-hint [role=status]')
  const hint = status.textContent
  let ratio = w.valueAsNumber / h.valueAsNumber
  function refresh() {
    const size = readSize(modal)
    for (const button of modal.querySelectorAll(
      '.gallery [data-action^="new:"], [data-action="newSvg:gallery"], [data-action^="sketch:"], [data-action="applySize"]',
    ))
      button.disabled = !size
    swap.disabled = !size
    lock.disabled = !size && !lock.checked
    status.textContent = size ? hint : `1~${maxSide} 사이의 정수를 입력하세요.`
    status.classList.toggle('invalid', !size)
    const index = presets.findIndex(([, width, height]) => size && sameSize(size, { width, height }))
    preset.value = index < 0 ? '' : String(index)
    if (size) preview(size, mode?.value)
  }
  lock.onchange = () => {
    if (lock.checked) ratio = w.valueAsNumber / h.valueAsNumber
    refresh()
  }
  w.oninput = h.oninput = (event) => {
    if (lock.checked && event.target.validity.valid) {
      if (event.target === w) h.value = Math.max(1, Math.round(w.valueAsNumber / ratio))
      else w.value = Math.max(1, Math.round(h.valueAsNumber * ratio))
    }
    refresh()
  }
  function set(width, height) {
    w.value = width
    h.value = height
    ratio = width / height
    refresh()
  }
  swap.onclick = () => set(h.valueAsNumber, w.valueAsNumber)
  preset.onchange = () => {
    if (!preset.value) return w.select()
    const [, width, height] = presets[preset.value]
    set(width, height)
  }
  if (mode) mode.onchange = refresh
  refresh()
}
