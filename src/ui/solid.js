import '../styles/solid.css'
import { solidRuler } from '../solid/ruler.js'
import { escape as esc } from '../shared/escape.js'
import { createSolidSnap, solidGuides } from '../solid/alignment.js'
import { mergeClay } from '../solid/clay.js'
import { refineClay } from '../solid/refine.js'
import { bindSculpt, sculptPanel } from './solid-sculpt.js'
import { addMannequin, figureChoices } from '../solid/figure.js'
import { projectPoint, renderSolid, screenDelta } from '../solid/render.js'
import {
  addSolid,
  appendModel,
  attachSolids,
  createScene,
  deleteModel,
  detachSolids,
  duplicateSolids,
  groupSolids,
  limits,
  listModels,
  maxItems,
  removeSolids,
  rotateInView,
  saveModel,
  selectionIds,
  snapSolids,
  transformSolids,
  types,
  withDescendants,
} from '../solid/scene.js'
import { icon } from './icons.js'

const size = { width: 600, height: 500 }
const modes = {
  volume: ['입체', '면과 입체감을 보며 조립해요.'],
  structure: ['구조선', '단면과 중심선을 따라 형태를 잡아요.'],
  xray: ['투시', '가려진 선까지 함께 봐요.'],
  outline: ['윤곽', '겹친 도형의 바깥 윤곽만 남겨요.'],
  lines: ['선화', '보이는 모서리와 윤곽을 남겨요.'],
  light: ['명암', '빛과 그늘의 경계도 밑그림 선에 포함돼요.'],
}
const views = {
  front: ['정면', 0, 0],
  side: ['옆면', 90, 0],
  top: ['위', 0, 90],
  iso: ['등각', -45, (Math.atan(1 / Math.SQRT2) * 180) / Math.PI],
}
const shapes = {
  sphere: '<circle cx="18" cy="18" r="13"/><path d="M10 15q1-5 6-6"/>',
  box: '<path d="m18 3 13 7v15l-13 8-13-8V10z"/><path d="m5 10 13 8 13-8M18 18v15"/>',
  cylinder: '<path d="M6 9v18a12 5 0 0 0 24 0V9"/><ellipse cx="18" cy="9" rx="12" ry="5"/>',
  cone: '<path d="M5 27 18 3l13 24a13 5 0 0 1-26 0Z"/><path d="M5 27a13 5 0 0 1 26 0" stroke-dasharray="2 3"/>',
  capsule:
    '<g transform="rotate(35 18 18)"><rect x="9" y="2" width="18" height="32" rx="9"/><path d="M9 11a9 4 0 0 0 18 0M9 25a9 4 0 0 0 18 0"/></g>',
  torus:
    '<g transform="rotate(-24 18 18)"><path fill-rule="evenodd" d="M2 18a16 11 0 1 1 32 0 16 11 0 1 1-32 0M10 17a8 4 0 1 1 16 0 8 4 0 1 1-16 0"/><path d="M11 19q7-5 14 0"/></g>',
  plane: '<path d="m2 20 13-12 19 8-13 12Z"/><path d="m9 14 18 8M12 24l12-12"/>',
  pipe: '<path d="M4 29V18Q4 5 18 5h10v10h-9q-5 0-5 5v9a5 3 0 0 1-10 0Z"/><ellipse cx="28" cy="10" rx="3" ry="5"/>',
}
const fields = {
  width: ['너비', 'size', 0],
  height: ['높이', 'size', 1],
  depth: ['깊이', 'size', 2],
  x: ['좌우 X', 'position', 0],
  y: ['상하 Y', 'position', 1],
  z: ['앞뒤 Z', 'position', 2],
  rx: ['X축', 'rotation', 0],
  ry: ['Y축', 'rotation', 1],
  rz: ['Z축', 'rotation', 2],
  taper: ['윗면 비율'],
  thickness: ['두께'],
  yaw: ['좌우 회전'],
  pitch: ['상하 회전'],
  zoom: ['확대'],
  perspective: ['원근감'],
  light: ['빛 방향'],
}
const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const details = {
  taper: { cone: '윗면 비율', box: '모서리 둥글기', sphere: '밑면 자르기', pipe: '펴기' },
  thickness: { torus: '두께', pipe: '두께' },
}

function ranges(...names) {
  return names
    .map((name) => {
      const [label, key] = fields[name]
      const [min, max] = limits[key ?? name]
      const unit =
        max <= 3 ? '%' : key === 'rotation' || ['yaw', 'pitch', 'light'].includes(name) ? '°' : ''
      return `<div class="solid-slider">
      <label for="solid-${name}">${label}</label>
      <input type="range" id="solid-${name}" name="${name}" min="${min}" max="${max}" step="${unit === '%' ? 0.01 : 1}" data-unit="${unit}">
      <output for="solid-${name}"></output>
    </div>`
    })
    .join('')
}

function action(key, label, symbol, title = label) {
  return `<button type="button" data-solid-${key} title="${title}" ${label ? '' : `aria-label="${title}"`}>
    ${symbol ? icon(symbol, 15) : ''}${label}</button>`
}

function options(group, entries) {
  return Object.entries(entries)
    .map(
      ([key, [name, hint]]) =>
        `<button type="button" data-solid-${group}="${key}" title="${group === 'mode' ? hint : name + ' 보기'}">${name}</button>`,
    )
    .join('')
}

function objectPanel() {
  return `<section data-solid-panel="object">
    <div class="solid-row solid-add-heading">
      <h3>도형 추가</h3>
      ${action('adjust', '크기 · 회전 · 위치', 'SlidersHorizontal', '선택한 도형 조절')}
    </div>
    <div class="solid-palette">${Object.entries(types)
      .map(
        ([type, label]) =>
          `<button type="button" data-solid-add="${type}" title="${label} 추가">
        <svg viewBox="0 0 36 36" aria-hidden="true">${shapes[type]}</svg>${label}
      </button>`,
      )
      .join('')}</div>
    <label class="solid-alignment">정렬 안내선
      <select name="alignment" title="현재 화면에서 도형의 중심과 가장자리를 맞춰요">
        <option value="off">끔</option>
        <option value="show" selected>표시만</option>
        <option value="snap">이동 시 자동 맞춤</option>
      </select>
    </label>
    <div class="solid-intro">
      <h3>조립하는 방법</h3>
      <p>도형을 끌어 옮기고 빈 곳을 끌어 돌려 보세요. 여러 도형을 함께 움직이려면 다중 선택 후 그룹으로 묶으세요.</p>
      <button type="button" data-solid-go-library>${icon('PersonStanding', 17)}인체 모형이나 저장한 모형 불러오기</button>
    </div>
    <div class="solid-selection">
      <div class="solid-row">
        <h3 data-solid-count></h3>
        ${action('multi', '다중 선택', 'Check', '여러 도형을 선택하거나 Shift를 누른 채 클릭')}
        ${action('all', '전체', '', '전체 선택 (Ctrl+A)')}
      </div>
      <div class="solid-items" role="group" aria-label="도형 목록"></div>
      <div class="solid-tools">
        ${action('duplicate', '복제', 'Copy', '선택한 도형 복제 (Ctrl+D)')}
        ${action('mirror', '대칭', 'FlipHorizontal2', '좌우 대칭으로 복제')}
        ${action('snap', '붙이기', 'Magnet', '가장 가까운 도형에 맞붙이기')}
        ${action('delete', '삭제', 'Trash2', '선택한 도형 삭제 (Delete)')}
        ${action('group', '그룹', '', '그룹으로 묶기 (Ctrl+G)')}
        ${action('ungroup', '그룹 해제', '', '그룹 풀기 (Ctrl+Shift+G)')}
        ${action('attach', '관절 연결', '', '처음 선택한 도형에 나머지 도형 연결')}
        ${action('detach', '연결 해제', '', '선택한 도형을 부모 도형에서 분리')}
      </div>
      <p class="solid-selection-help"></p>
    </div>
    <div class="solid-properties">
      <div class="solid-row"><h3>크기</h3>
        <label><input type="checkbox" name="uniform">비율 유지</label>
      </div>
      ${ranges('width', 'height', 'depth', 'taper', 'thickness')}
      <h3>회전</h3>${ranges('rx', 'ry', 'rz')}
      <h3>위치</h3>${ranges('x', 'y', 'z')}
    </div>
  </section>`
}

function cameraPanel() {
  return `<section data-solid-panel="camera" hidden>
    <div class="solid-row"><h3>시점</h3>${action('home', '기본 시점', 'Focus')}</div>
    ${ranges('yaw', 'pitch', 'zoom', 'perspective')}
    <label><input type="checkbox" name="alignRuler">투시 자 맞추기</label>
    <p>원근감이 있을 때 캔버스의 투시 자를 이 시점에 맞출 수 있어요.</p>
    <h3>조명</h3>${ranges('light')}
    <p>입체와 명암 보기에서 빛의 방향을 확인하세요.</p>
    <h3>키보드 조작</h3>
    <p>방향키로 선택한 도형을 옮겨요. 선택을 풀면 시점을 돌릴 수 있어요. Shift와 함께 누르면 더 크게 움직여요.</p>
  </section>`
}

function libraryPanel() {
  return `<section data-solid-panel="library" hidden>
    <h3>모형 저장</h3>
    <div class="solid-row">
      <input type="text" name="modelName" aria-label="모형 이름" placeholder="모형 이름" maxlength="40">
      <button type="button" data-model-save>${icon('Save', 15)}저장</button>
    </div>
    <p>조립 원본과 조각 결과, 시점과 표시 방식을 이 브라우저에 저장해요.</p>
    <h3>저장한 모형</h3>
    <select name="savedModel" aria-label="저장한 모형"></select>
    <svg class="solid-preview" viewBox="0 0 600 500" role="img" aria-label="저장한 모형 미리보기"></svg>
    <div class="solid-row">
      <button type="button" data-model-load>불러오기</button>
      <button type="button" data-model-insert>${icon('Plus', 15)}현재 모형에 추가</button>
      <button type="button" data-model-remove aria-label="저장한 모형 삭제">${icon('Trash2', 15)}</button>
    </div>
    <p role="status" data-model-status></p>
    <p data-model-sculpt-note hidden>조각한 모형은 불러오기로 열 수 있어요. 다른 도형을 추가하려면 조립 원본으로 돌아가세요.</p>
    <h3>인체 모형</h3>
    <select name="figureChoice" aria-label="인체 포즈"></select>
    ${action('figure', '인체 모형 넣기', 'PersonStanding')}
    <p>포즈를 입체 도형으로 가져와요. 그룹을 풀면 부위별로 조절할 수 있어요.</p>
  </section>`
}

function workspace() {
  return `<div class="solid-editor">
    <div class="solid-workspace">
      <div class="solid-modes" role="group" aria-label="표시 방식">${options('mode', modes)}</div>
      <div class="solid-board">
        <svg class="solid-stage" viewBox="0 0 600 500" role="group" aria-label="입체 모형 조작 화면"
          aria-describedby="solid-help" tabindex="0"></svg>
        <span class="solid-cursor" aria-hidden="true" hidden></span>
        <span class="solid-mirror-cursor" aria-hidden="true" hidden></span>
        <div class="solid-empty">
          <svg viewBox="0 0 140 84" aria-hidden="true">
            <g transform="translate(3 14) scale(2.1)">${shapes.box}</g>
            <g transform="translate(72 0) scale(1.9)">${shapes.cylinder}</g>
            <g transform="translate(55 31) scale(1.55)">${shapes.sphere}</g>
          </svg>
          <strong>도형을 골라 조립해 보세요</strong>
          <span>내 모형에서 저장한 모형이나 인체 포즈를 불러올 수 있어요.</span>
        </div>
        <svg class="solid-axes" viewBox="-45 -45 90 90" aria-hidden="true"></svg>
        <p id="solid-help" role="status"></p>
        <button hidden type="button" data-solid-handle="rotate" aria-label="화면 기준 회전" title="끌어서 회전 · 누르면 15° 회전">${icon('RotateCcw', 14)}</button>
        <button hidden type="button" data-solid-handle="scale" aria-label="비율을 유지하며 크기 조절" title="끌어서 크기 조절 · 누르면 10% 확대">${icon('Maximize2', 14)}</button>
      </div>
      <div class="solid-row solid-presets">
        <div role="group" aria-label="시점 선택">${options('view', views)}</div>
        <div role="group" aria-label="확대 비율">
          ${action('out', '', 'Minus', '축소')}${action('zoom', '100%', '', '확대 비율 초기화')}${action('in', '', 'Plus', '확대')}
        </div>
      </div>
    </div>
    <aside class="solid-sidebar" aria-label="입체 모형 설정">
      <nav aria-label="모형 설정">
        <button type="button" data-solid-tab="object">${icon('Layers', 15)}조립</button>
        <button type="button" data-solid-tab="sculpt">${icon('Brush', 15)}조각</button>
        <button type="button" data-solid-tab="camera">${icon('Focus', 15)}시점과 빛</button>
        <button type="button" data-solid-tab="library" data-solid-library>${icon('FolderOpen', 15)}내 모형</button>
      </nav>
      ${objectPanel()}${sculptPanel()}${cameraPanel()}${libraryPanel()}
    </aside>
    <footer>
      ${action('undo', '', 'Undo2', '실행 취소 (Ctrl+Z)')}${action('redo', '', 'Redo2', '다시 실행 (Ctrl+Shift+Z)')}
      ${action('reset', '초기화', 'RotateCcw', '새 모형으로 시작')}
      <p>캔버스에는 선만 추가돼요. 입체로 다시 쓰려면 내 모형에 저장하세요.</p>
      <button type="button" class="primary" data-solid-apply>캔버스에 추가${icon('ArrowRight', 17)}</button>
    </footer>
  </div>`
}

function bindLibrary(find, current, load, insert) {
  const name = find('[name=modelName]')
  const select = find('[name=savedModel]')
  const poses = find('[name=figureChoice]')
  const preview = find('.solid-preview')
  const save = find('[data-model-save]')
  const open = find('[data-model-load]')
  const add = find('[data-model-insert]')
  const remove = find('[data-model-remove]')
  let entries, figures, confirming

  function message(text) {
    confirming = false
    remove.innerHTML = icon('Trash2', 15)
    remove.setAttribute('aria-label', '저장한 모형 삭제')
    find('[data-model-status]').textContent = text
  }
  function refresh(key, text = '') {
    try {
      entries = listModels()
    } catch {
      entries = []
      text = '브라우저 저장소를 사용할 수 없어요.'
    }
    select.replaceChildren(...entries.map((entry) => new Option(entry.name, entry.key)))
    if (!entries.length) select.add(new Option('저장한 모형이 없어요', ''))
    if (entries.some((entry) => entry.key === key)) select.value = key
    select.disabled = open.disabled = add.disabled = remove.disabled = preview.hidden = !entries.length
    select.onchange()
    message(text)
  }
  select.onchange = () => {
    const entry = entries[select.selectedIndex]
    const locked = !!current().scene.sculpt
    add.disabled = !entry || locked || !!entry.scene.sculpt
    find('[data-solid-figure]').disabled = locked
    find('[data-model-sculpt-note]').hidden = !locked && !entry?.scene.sculpt
    preview.innerHTML = entry ? renderSolid(entry.scene, entry.mode).svg : ''
    message('')
  }
  name.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.isComposing) save.click()
  }
  save.onclick = () => {
    const { scene, mode } = current()
    if (!name.value.trim()) {
      message('저장할 이름을 입력하세요.')
      name.focus()
      return
    }
    try {
      const entry = saveModel(name.value, scene, mode)
      name.value = ''
      refresh(entry.key, '내 모형에 저장했어요.')
    } catch {
      message('저장하지 못했어요. 브라우저 저장 공간을 확인하세요.')
    }
  }
  open.onclick = () => load(structuredClone(entries[select.selectedIndex]))
  add.onclick = () => insert((scene) => appendModel(scene, entries[select.selectedIndex].scene))
  remove.onclick = () => {
    if (!confirming) {
      confirming = true
      remove.textContent = '삭제'
      remove.setAttribute('aria-label', '삭제 확인')
      find('[data-model-status]').textContent = '저장한 모형을 지우려면 삭제를 한 번 더 누르세요.'
      return
    }
    try {
      deleteModel(select.value)
      refresh(null, '저장한 모형을 지웠어요.')
    } catch {
      message('모형을 삭제하지 못했어요.')
    }
  }
  find('[data-solid-figure]').onclick = () =>
    insert((scene) => addMannequin(scene, figures[poses.selectedIndex].rig))
  return () => {
    refresh(select.value)
    figures = figureChoices()
    poses.replaceChildren(...figures.map((figure, index) => new Option(figure.name, index)))
  }
}

function orientation(view) {
  return ['X', 'Y', 'Z']
    .map((axis, i) => {
      const [px, py, z] = projectPoint(
        [0, 1, 2].map((j) => (i === j ? 25 : 0)),
        { ...view, zoom: 1, perspective: 0 },
      )
      const x = px - 300,
        y = py - 250
      const color = ['#b0494b', '#147865', '#4d50bf'][i]
      if (Math.hypot(x, y) < 8) return ''
      return `<g opacity="${z < 0 ? 0.65 : 1}">
      <path d="M0 0L${x} ${y}" stroke="${color}" stroke-width="2"/>
      <text x="${x * 1.38}" y="${y * 1.38 + 4}" text-anchor="middle" fill="${color}">${axis}</text>
    </g>`
    })
    .join('')
}

function updateSliders(sliders, item, view, active, sameType) {
  for (const input of sliders) {
    const { name } = input
    const [, key, axis] = fields[name]
    const special = details[name]
    if (special) {
      input.parentElement.hidden = !sameType || !special[item?.type]
      if (input.parentElement.hidden) continue
      input.previousElementSibling.textContent = special[item.type]
    }
    if (key && !item) continue
    const value = key ? item[key][axis] : special ? item[name] : view[name]
    if (active !== name) {
      if (key === 'position') {
        input.max = Math.max(350, Math.ceil(Math.abs(value)))
        input.min = -Number(input.max)
      }
      if (key === 'size') input.max = Math.max(360, Math.ceil(value))
      input.value = value
    }
    const { min, max, valueAsNumber: n } = input
    const unit = input.dataset.unit
    const formatted = Math.round(n * (unit === '%' ? 100 : 1)) + unit
    input.nextElementSibling.textContent = formatted
    input.setAttribute('aria-valuetext', formatted)
    input.style.setProperty('--p', (100 * (n - min)) / (max - min) + '%')
  }
}

export function openSolid({ modal, dialog, doc, onApply, smartGuides = true }) {
  dialog('입체 모형', workspace())
  const editor = modal.querySelector('.solid-editor')
  const find = (selector) => editor.querySelector(selector)
  const all = (selector) => editor.querySelectorAll(selector)
  const button = (key) => find(`[data-solid-${key}]`)
  const field = (name) => find(`[name="${name}"]`)
  const stage = find('.solid-stage')
  const board = find('.solid-board')
  const handles = all('[data-solid-handle]')
  const help = find('#solid-help')
  const list = find('.solid-items')
  const sliders = all('section:not([data-solid-panel=sculpt]) input[type=range]')
  const sculpt = bindSculpt(editor, stage)
  const alignment = field('alignment')
  const alignmentKey = 'hydraw-solid-alignment'
  alignment.value = smartGuides ? 'show' : 'off'
  try {
    const saved = localStorage.getItem(alignmentKey)
    if (['show', 'snap', 'off'].includes(saved)) alignment.value = saved
  } catch {}
  alignment.onchange = () => {
    try {
      localStorage.setItem(alignmentKey, alignment.value)
    } catch {}
    if (alignment.value !== 'off')
      hint(
        alignment.value === 'snap'
          ? '화면에서 중심과 가장자리를 맞춰요. Alt를 누르면 잠시 풀려요.'
          : '중심은 점선, 가장자리는 실선으로 표시해요.',
      )
    else defaultHint()
  }
  const undo = [],
    redo = []
  let scene = createScene()
  let mode = 'volume'
  let ids = []
  let multi = false
  let frame, drag, slider, messageTimer, clay
  let paths = []
  let bounds = {}
  let listMarkup = ''

  // Sculpt strokes replace the skin immutably. Reuse it for view changes
  // and history instead of cloning thousands of triangles per pointer move.
  const copyScene = (source) =>
    source.sculpt ? { ...source, view: { ...source.view } } : structuredClone(source)
  const snapshot = () => ({ scene: copyScene(scene), mode, ids: [...ids] })
  const first = () => scene.items.find((item) => item.id === ids[0])
  const pressed = (node, state) => node.setAttribute('aria-pressed', String(state))

  function hint(text) {
    clearTimeout(messageTimer)
    help.textContent = text
    messageTimer = setTimeout(defaultHint, 3000)
  }
  function defaultHint() {
    clearTimeout(messageTimer)
    help.textContent = scene.sculpt
      ? scene.sculpt.posing
        ? '화면을 끌어 시점 회전 · 관절 자세에서 각도 조절'
        : sculpt.active()
          ? '표면을 끌어 조각 · 빈 곳을 끌어 시점 회전'
          : '화면을 끌어 시점 회전 · 조각 탭에서 다듬기'
      : scene.items.length
        ? '도형을 끌어 이동 · 빈 곳을 끌어 시점 회전'
        : ''
  }

  function placeHandles() {
    const boxes = ids.map((id) => bounds[id]).filter(Boolean)
    const hidden = !boxes.length || find('[data-solid-panel=object]').hidden
    for (const node of handles) node.hidden = hidden
    if (hidden) return
    // Use pixels for the hit areas, even on small screens and at low zoom.
    const { width, height } = stage.getBoundingClientRect()
    const scale = Math.min(width / 600, height / 500)
    const left = (width - 600 * scale) / 2,
      top = (height - 500 * scale) / 2
    const x = (key) => boxes.map((b) => left + b[key] * scale)
    const y = (key) => boxes.map((b) => top + b[key] * scale)
    const right = Math.max(...x('right'))
    const middle = (right + Math.min(...x('left'))) / 2
    const clamp = (n, limit) => Math.max(20, Math.min(n, limit - 20))
    const upper = Math.min(...y('top'))
    const lower = Math.max(...y('bottom'))
    const midY = (upper + lower) / 2
    const rotateY = clamp(upper - 22, height)
    const scaleY = clamp(lower + 15, height)
    let rotateX = clamp(middle, width)
    let scaleX = clamp(Math.max(right + 15, middle + 30), width)
    // Leave room to move a small shape even against the board edge.
    if (Math.abs(midY - rotateY) < 21) rotateX = clamp(middle + (middle < 60 ? 40 : -40), width)
    if (Math.abs(midY - scaleY) < 21 && Math.abs(middle - scaleX) < 21)
      scaleX = clamp(middle - 40, width)
    if (scaleY - rotateY < 40 && Math.abs(scaleX - rotateX) < 40) {
      const direction = middle < width / 2 ? 1 : -1
      rotateX = clamp(clamp(middle, width) + direction * 40, width)
      scaleX = clamp(rotateX + direction * 40, width)
    }
    const [rotate, resize] = handles
    Object.assign(rotate.style, { left: rotateX + 'px', top: rotateY + 'px' })
    Object.assign(resize.style, { left: scaleX + 'px', top: scaleY + 'px' })
  }
  const observer = new ResizeObserver(() => {
    if (!modal.open || !editor.isConnected) observer.disconnect()
    else placeHandles()
  })
  observer.observe(stage)

  function updateList() {
    const groups = [...new Set(scene.items.map((item) => item.group).filter(Boolean))]
    const markup = scene.items
      .map(({ id, type, group }, index) => {
        const parent = scene.joints.find((joint) => joint.child === id)?.parent
        const info = group ? ` · 그룹 ${groups.indexOf(group) + 1}` : ''
        const joint = parent
          ? ` · ${scene.items.findIndex((item) => item.id === parent) + 1}번에 연결`
          : ''
        return `<button type="button" data-solid-select="${esc(id)}" aria-pressed="${ids.includes(id)}">
        ${index + 1} ${types[type]}${info}${joint}
      </button>`
      })
      .join('')
    if (markup === listMarkup) return
    listMarkup = markup
    const focused = document.activeElement?.dataset.solidSelect
    list.innerHTML = markup
    const buttons = [...list.children]
    buttons.find((node) => node.dataset.solidSelect === focused)?.focus({ preventScroll: true })
    const selected = buttons.find((node) => node.dataset.solidSelect === ids.at(-1))
    if (selected) list.scrollTop = selected.offsetTop + selected.offsetHeight / 2 - list.clientHeight / 2
  }

  function sync() {
    sculpt.sync(scene)
    find('[data-solid-tab=object]').disabled = !!scene.sculpt
    const item = first()
    const count = scene.items.length
    const selected = scene.items.filter((solid) => ids.includes(solid.id))
    find('.solid-intro').hidden = !!count
    find('.solid-empty').hidden = !!count
    find('.solid-selection').hidden = !count
    find('.solid-properties').hidden = !item
    button('adjust').hidden = !item
    find('[data-model-save]').disabled = !count
    button('count').textContent = `선택 ${ids.length} / ${count}`
    button('undo').disabled = !undo.length
    button('redo').disabled = !redo.length
    for (const key of ['delete', 'duplicate', 'mirror']) button(key).disabled = !item
    button('snap').disabled = !item || ids.length === count
    button('group').disabled =
      ids.length < 2 || (!!item?.group && selected.every((s) => s.group === item.group))
    button('ungroup').disabled = !selected.some((s) => s.group)
    button('attach').disabled = ids.length < 2
    button('detach').disabled = !scene.joints.some(({ child }) => ids.includes(child))
    pressed(button('multi'), multi)
    for (const node of all('[data-solid-mode]')) pressed(node, node.dataset.solidMode === mode)
    const { yaw, pitch, zoom, perspective } = scene.view
    for (const node of all('[data-solid-view]')) {
      const [, y, p] = views[node.dataset.solidView]
      pressed(node, yaw === y && pitch === p && (node.dataset.solidView !== 'iso' || !perspective))
    }
    button('zoom').textContent = Math.round(zoom * 100) + '%'
    button('in').disabled = zoom >= limits.zoom[1]
    button('out').disabled = zoom <= limits.zoom[0]
    field('alignRuler').disabled = !perspective
    find('.solid-selection-help').textContent =
      ids.length > 1
        ? `첫 선택(${scene.items.indexOf(item) + 1}번)을 기준으로 조절해요. 관절 연결 시 이 도형이 부모가 돼요.`
        : multi
          ? '도형을 더 눌러 선택하거나 다시 눌러 빼세요.'
          : 'Shift를 누르거나 다중 선택을 켜서 여러 도형을 선택하세요.'
    updateList()
    updateSliders(
      sliders,
      item,
      scene.view,
      slider?.name,
      selected.every((s) => s.type === item.type),
    )
  }
  function paint() {
    frame = undefined
    if (!editor.isConnected || !modal.open) return
    const result = renderSolid(scene, mode, ids, sculpt.active() && !scene.sculpt?.posing)
    clay = result.clay
    paths = result.paths
    bounds = result.bounds
    const adjusting =
      (drag?.changed && (drag.id || drag.handle === 'scale')) ||
      (slider && ['size', 'position'].includes(fields[slider.name]?.[1]))
    const guides =
      adjusting && alignment.value !== 'off' && !drag?.bypass
        ? solidGuides(bounds, withDescendants(scene, ids), 1 / stage.getScreenCTM().a)
        : ''
    stage.innerHTML = result.svg + guides + sculpt.marker(clay, scene.view)
    button('apply').disabled = !paths.length
    find('.solid-axes').innerHTML = orientation(scene.view)
    sync()
    placeHandles()
  }
  function schedule() {
    if (frame === undefined) frame = requestAnimationFrame(paint)
  }
  function commit(before) {
    const changed =
      scene.sculpt || before.scene.sculpt
        ? scene.sculpt !== before.scene.sculpt ||
          JSON.stringify(scene.view) !== JSON.stringify(before.scene.view)
        : JSON.stringify(before.scene) !== JSON.stringify(scene)
    if (changed || mode !== before.mode) {
      undo.push(before)
      if (undo.length > 64) undo.shift()
      redo.length = 0
    }
    defaultHint()
    schedule()
  }
  function edit(change) {
    const before = snapshot()
    const message = change()
    commit(before)
    if (typeof message === 'string') hint(message)
  }
  function restore(stack, other) {
    if (!stack.length) return
    other.push(snapshot())
    const wasClay = !!scene.sculpt
    ;({ scene, mode, ids } = stack.pop())
    if (wasClay !== !!scene.sculpt) tab(scene.sculpt ? 'sculpt' : 'object')
    else sculpt.sync(scene)
    defaultHint()
    schedule()
  }

  function tab(name) {
    for (const node of all('[data-solid-tab]')) pressed(node, node.dataset.solidTab === name)
    for (const section of all('[data-solid-panel]')) section.hidden = section.dataset.solidPanel !== name
    if (name === 'library') refreshLibrary()
    sculpt.sync(scene)
    if (scene.sculpt) schedule()
    defaultHint()
    placeHandles()
  }
  function select(id, additive) {
    const next = selectionIds(scene, id)
    if (!additive) ids = next
    else if (ids.includes(id)) ids = ids.filter((key) => !next.includes(key))
    else ids = [...ids, ...next]
    schedule()
  }
  function insert(make) {
    if (scene.sculpt) return
    edit(() => {
      let added
      try {
        added = make(scene)
      } catch (error) {
        return error.message
      }
      if (!added.length) return `모형 하나에 도형을 ${maxItems}개까지 넣을 수 있어요.`
      ids = added
      tab('object')
    })
  }
  const refreshLibrary = bindLibrary(
    find,
    snapshot,
    (entry) =>
      edit(() => {
        scene = entry.scene
        mode = entry.mode
        ids = []
        tab(scene.sculpt ? 'sculpt' : 'object')
        return '모형을 불러왔어요.'
      }),
    insert,
  )
  for (const node of all('[data-solid-tab]')) node.onclick = () => tab(node.dataset.solidTab)
  button('merge').onclick = () =>
    edit(() => {
      try {
        scene.sculpt = mergeClay(scene.items, sculpt.blend, sculpt.chosen())
      } catch (error) {
        return error.message
      }
      ids = []
      multi = false
      mode = 'volume'
      tab('sculpt')
    })
  field('sculptSymmetry').onchange = () =>
    edit(() => {
      scene.sculpt = { ...scene.sculpt, symmetry: field('sculptSymmetry').checked }
      if (scene.sculpt.symmetry) return '조각을 시작한 모형의 중심을 기준으로 좌우에 함께 적용해요.'
    })
  button('unmask').onclick = () =>
    edit(() => {
      scene.sculpt = { ...scene.sculpt, mask: undefined }
    })
  button('refine').onclick = () =>
    edit(() => {
      try {
        const count = scene.sculpt.vertices.length
        scene.sculpt = refineClay(scene.sculpt)
        const added = scene.sculpt.vertices.length - count
        return added
          ? `늘어난 곳에 점 ${added}개를 추가해 표면을 정리했어요.`
          : '표면의 점 간격을 고르게 정리했어요.'
      } catch (error) {
        return error.message
      }
    })
  function setPose(pose, posing = true) {
    scene.sculpt = { ...scene.sculpt, pose, posing }
    sculpt.sync(scene)
  }
  const zeroPose = () => scene.joints.map(() => [0, 0, 0])
  button('pose').onclick = () => {
    if (!scene.sculpt.posing) edit(() => setPose(scene.sculpt.pose ?? zeroPose()))
  }
  button('rest').onclick = () => {
    if (scene.sculpt.posing) edit(() => setPose(scene.sculpt.pose, false))
  }
  button('reset-pose').onclick = () => edit(() => setPose(zeroPose()))
  button('reset-joint').onclick = () =>
    edit(() => {
      const pose = scene.sculpt.pose.slice()
      pose[sculpt.joint.value] = [0, 0, 0]
      setPose(pose)
    })
  sculpt.joint.onchange = schedule
  all('[data-solid-pose-panel] input').forEach((input, axis) => {
    input.oninput = () => {
      if (!slider) slider = { name: input.name, before: snapshot() }
      const pose = scene.sculpt.pose.slice()
      const i = sculpt.joint.value
      pose[i] = [...pose[i]]
      pose[i][axis] = input.valueAsNumber
      setPose(pose)
      schedule()
    }
    input.onchange = () => {
      if (slider) commit(slider.before)
      slider = undefined
    }
  })
  button('revert').onclick = () =>
    edit(() => {
      // Detach the editable assembly from the shared sculpt history.
      const { sculpt: skin, ...assembly } = scene
      scene = structuredClone(assembly)
      tab('object')
      return '조립 원본으로 돌아왔어요. 실행 취소로 조각을 복원할 수 있어요.'
    })
  button('go-library').onclick = () => tab('library')
  button('adjust').onclick = () => {
    find('.solid-properties').scrollIntoView({ block: 'start' })
    field('width').focus({ preventScroll: true })
  }
  for (const node of all('[data-solid-add]'))
    node.onclick = () =>
      insert((target) => {
        const item = addSolid(target, node.dataset.solidAdd)
        return item ? [item.id] : []
      })
  for (const node of all('[data-solid-mode]'))
    node.onclick = () =>
      edit(() => {
        mode = node.dataset.solidMode
        return modes[mode][1]
      })
  for (const node of all('[data-solid-view]'))
    node.onclick = () =>
      edit(() => {
        const [, yaw, pitch] = views[node.dataset.solidView]
        Object.assign(scene.view, { yaw, pitch })
        if (node.dataset.solidView === 'iso') scene.view.perspective = 0
      })
  list.onclick = (event) => {
    const id = event.target.closest('button')?.dataset.solidSelect
    if (id) select(id, multi || event.shiftKey)
  }
  button('undo').onclick = () => restore(undo, redo)
  button('redo').onclick = () => restore(redo, undo)
  button('reset').onclick = () =>
    edit(() => {
      scene = createScene()
      mode = 'volume'
      ids = []
      multi = false
      tab('object')
    })
  button('multi').onclick = () => {
    multi = !multi
    sync()
  }
  button('all').onclick = () => {
    ids = scene.items.map((item) => item.id)
    schedule()
  }
  button('duplicate').onclick = () => insert((target) => duplicateSolids(target, ids))
  button('mirror').onclick = () => insert((target) => duplicateSolids(target, ids, true))
  button('delete').onclick = () =>
    edit(() => {
      removeSolids(scene, ids)
      ids = []
    })
  button('group').onclick = () => edit(() => groupSolids(scene, ids))
  button('ungroup').onclick = () => edit(() => groupSolids(scene, ids, true))
  button('snap').onclick = () =>
    edit(() => (snapSolids(scene, ids) ? '가까운 도형에 붙였어요.' : '붙일 다른 도형이 필요해요.'))
  button('attach').onclick = () =>
    edit(() => {
      if (!attachSolids(scene, ids)) return '서로 연결된 관절은 순환할 수 없어요.'
      ids = []
      multi = false
      return '연결한 도형을 골라 회전해 보세요.'
    })
  button('detach').onclick = () => edit(() => detachSolids(scene, ids))
  button('home').onclick = () =>
    edit(() => {
      scene.view = createScene().view
    })
  const zoomBy = (delta) =>
    edit(() => {
      scene.view.zoom = Math.max(
        limits.zoom[0],
        Math.min(limits.zoom[1], Math.round((scene.view.zoom + delta) * 100) / 100),
      )
    })
  button('in').onclick = () => zoomBy(0.1)
  button('out').onclick = () => zoomBy(-0.1)
  button('zoom').onclick = () =>
    edit(() => {
      scene.view.zoom = 1
    })
  button('apply').onclick = () => {
    if (frame !== undefined) {
      cancelAnimationFrame(frame)
      paint()
    }
    if (!paths.length) return
    const result = { dividers: paths, size }
    if (field('alignRuler').checked && scene.view.perspective)
      result.perspective = solidRuler(scene.view, size, doc)
    onApply(result)
  }

  for (const input of sliders) {
    const { name } = input
    input.oninput = () => {
      if (!slider) slider = { name, before: snapshot() }
      scene = copyScene(slider.before.scene)
      const [, key, axis] = fields[name]
      const value = input.valueAsNumber
      if (key) {
        const initial = first()[key][axis]
        const uniform = field('uniform').checked
        const delta = [0, 1, 2].map((i) => (i === axis ? value - initial : 0))
        if (key === 'size')
          transformSolids(scene, ids, {
            scale: [0, 1, 2].map((i) => (i === axis || uniform ? value / initial : 1)),
          })
        if (key === 'rotation') {
          // An isolated solid can retain the chosen Euler angles, even past 90°.
          const linked = scene.joints.some(({ parent, child }) => parent === ids[0] || child === ids[0])
          if (ids.length === 1 && !linked) first().rotation[axis] = value
          else transformSolids(scene, ids, { rotate: delta })
        }
        if (key === 'position') transformSolids(scene, ids, { move: delta })
      } else if (name in scene.view) scene.view[name] = value
      else for (const item of scene.items) if (ids.includes(item.id)) item[name] = value
      schedule()
    }
    input.onchange = () => {
      if (slider) commit(slider.before)
      slider = undefined
    }
  }

  function orbit(dx, dy) {
    const view = scene.view
    view.yaw = (((Math.round(view.yaw - dx) % 360) + 540) % 360) - 180
    view.pitch = Math.min(limits.pitch[1], Math.max(limits.pitch[0], Math.round(view.pitch + dy)))
  }
  function move(id, dx, dy, px) {
    const item = scene.items.find((s) => s.id === id)
    const depth = projectPoint(item.position, scene.view)[2]
    if (drag && !drag.bypass && alignment.value === 'snap') {
      drag.snap ??= createSolidSnap(scene, bounds, withDescendants(scene, ids), depth)
      ;[dx, dy] = drag.snap(dx, dy, px)
    }
    transformSolids(scene, ids, { move: screenDelta(dx, dy, scene.view, depth) })
  }
  function transformCenter(handle) {
    const items = scene.items.filter((item) => ids.includes(item.id))
    const joint =
      handle === 'rotate' && items.length === 1 && scene.joints.find(({ child }) => child === ids[0])
    const center = joint
      ? joint.pivot
      : [0, 1, 2].map((i) => items.reduce((sum, item) => sum + item.position[i], 0) / items.length)
    const [x, y] = projectPoint(center, scene.view)
    return new DOMPoint(x, y).matrixTransform(stage.getScreenCTM())
  }
  function resize(factor) {
    transformSolids(scene, ids, { scale: [factor, factor, factor] })
  }
  function stepHandle(handle) {
    edit(() => (handle === 'rotate' ? rotateInView(scene, ids, 15) : resize(1.1)))
  }
  for (const node of handles)
    node.onclick = (event) => {
      if (event.detail === 0) stepHandle(node.dataset.solidHandle)
    }
  board.onpointerdown = (event) => {
    if (drag || slider || event.button !== 0) return
    if (scene.sculpt && frame !== undefined) {
      cancelAnimationFrame(frame)
      paint()
    }
    const handle = event.target.closest('[data-solid-handle]')?.dataset.solidHandle
    const id = scene.sculpt ? undefined : event.target.closest('[data-solid-id]')?.dataset.solidId
    const pos = clay && sculpt.active() && sculpt.point(event, clay, scene.view)
    const stroke = pos && sculpt.begin(clay, scene.view, pos)
    const additive = multi || event.shiftKey
    const selected = ids.includes(id)
    if (id && !selected) select(id, additive)
    stage.focus({ preventScroll: true })
    stage.setPointerCapture(event.pointerId)
    stage.dataset.drag = stroke ? 'sculpt' : handle || (id ? 'move' : 'orbit')
    drag = {
      stroke,
      handle,
      center: handle && transformCenter(handle),
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      id,
      selected,
      additive,
      before: snapshot(),
    }
    if (stroke) {
      scene.sculpt = stroke(pos.x, pos.y, pos.force)
      schedule()
    } else sculpt.hide()
    event.preventDefault()
  }
  function updateDrag(dx, dy, bypass) {
    Object.assign(drag, { changed: true, dx, dy, bypass })
    scene = copyScene(drag.before.scene)
    const scale = stage.getScreenCTM().a
    if (drag.handle) {
      const x = drag.x - drag.center.x,
        y = drag.y - drag.center.y
      if (drag.handle === 'rotate') {
        const radians = Math.atan2(y, x) - Math.atan2(y + dy, x + dx)
        rotateInView(scene, ids, (radians * 180) / Math.PI)
      } else {
        const ratio = Math.hypot(x + dx, y + dy) / Math.max(1, Math.hypot(x, y))
        resize(Math.max(0.01, Math.min(100, ratio)))
      }
    } else if (drag.id) move(drag.id, dx / scale, dy / scale, 1 / scale)
    else orbit(dx * 0.55, dy * 0.55)
    schedule()
  }
  stage.onpointermove = (event) => {
    if (!drag && sculpt.active()) {
      sculpt.point(event, clay, scene.view)
      return
    }
    if (event.pointerId !== drag?.pointer) return
    if (drag.stroke) {
      const pos = sculpt.point(event, clay, scene.view)
      scene.sculpt = drag.stroke(pos.x, pos.y, pos.force)
      schedule()
      return
    }
    const dx = event.clientX - drag.x,
      dy = event.clientY - drag.y
    if (!drag.changed && Math.hypot(dx, dy) < 3) return
    updateDrag(dx, dy, event.altKey)
  }
  function toggleBypass(event) {
    if (event.key !== 'Alt' || !drag?.changed || !drag.id || alignment.value === 'off') return
    event.preventDefault()
    if (!event.repeat) updateDrag(drag.dx, drag.dy, event.type === 'keydown')
  }
  stage.onkeydown = stage.onkeyup = toggleBypass
  stage.onpointerup =
    stage.onpointercancel =
    stage.onlostpointercapture =
      (event) => {
        if (event.pointerId !== drag?.pointer) return
        if (drag.stroke) {
          if (event.type === 'pointerup') {
            const pos = sculpt.point(event)
            scene.sculpt = drag.stroke(pos.x, pos.y, pos.force)
            commit(drag.before)
          } else {
            scene = drag.before.scene
            schedule()
          }
          sculpt.hide()
        } else if (drag.changed) commit(drag.before)
        else if (drag.handle) {
          if (event.type === 'pointerup') stepHandle(drag.handle)
        } else if (drag.selected) select(drag.id, drag.additive)
        else if (!drag.id) {
          ids = []
          schedule()
        }
        drag = undefined
        delete stage.dataset.drag
      }

  editor.onkeydown = (event) => {
    if (event.isComposing || event.target.matches('input[type=text],select') || drag || slider) return
    const command = event.ctrlKey || event.metaKey
    const action = command
      ? {
          KeyZ: event.shiftKey ? 'redo' : 'undo',
          KeyY: 'redo',
          KeyA: 'all',
          KeyD: 'duplicate',
          KeyG: event.shiftKey ? 'ungroup' : 'group',
        }[event.code]
      : ['Delete', 'Backspace'].includes(event.key)
        ? 'delete'
        : null
    if (action) {
      event.preventDefault()
      if (!scene.sculpt || action === 'undo' || action === 'redo') button(action).click()
    } else if (!command && !event.target.matches('input') && Object.hasOwn(arrows, event.key)) {
      event.preventDefault()
      const step = event.shiftKey ? 10 : 1
      const [dx, dy] = arrows[event.key].map((n) => n * step)
      edit(() => (ids.length ? move(ids[0], dx, dy) : orbit(dx, dy)))
    }
  }
  tab('object')
  defaultHint()
  paint()
}
