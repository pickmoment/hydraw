import '../styles/figure.css'
import {
  createRig,
  getDepth,
  moveJoint,
  presets,
  projectRig,
  resizeRig,
  setDepth,
} from '../figure/rig.js'
import { deletePose, handShapes, limits, listPoses, savePose } from '../figure/library.js'
import { figurePaths, figurePreview } from '../figure/render.js'
import { escape as esc } from '../shared/escape.js'
import { icon } from './icons.js'

const size = { width: 520, height: 600 }
const viewBox = `0 0 ${size.width} ${size.height}`
const modes = { skeleton: '골격', volume: '덩어리', outline: '윤곽' }
const joints = {
  head: '머리 방향',
  leftWrist: '왼쪽 손목',
  rightWrist: '오른쪽 손목',
  leftAnkle: '왼쪽 발목',
  rightAnkle: '오른쪽 발목',
}
const depthJoints = Object.keys(joints).filter((key) => key !== 'head')
const angle = (label) => ({ label, step: 1, format: (v) => v + '°' })
const ratio = (label) => ({ label, step: 0.01, format: (v) => Math.round(v * 100) + '%' })
const settings = {
  yaw: angle('좌우 회전'),
  pitch: angle('상하 회전'),
  heads: { label: '등신', step: 0.1, format: (v) => v + '등신' },
  build: ratio('체격'),
  shoulderWidth: ratio('어깨 너비'),
  hipWidth: ratio('골반 너비'),
  lean: angle('앞뒤 숙이기'),
  tilt: angle('좌우 기울기'),
  twist: angle('상체 비틀기'),
  bend: angle('팔꿈치 방향'),
  foot: angle('발끝 각도'),
  depth: {
    label: '앞뒤 위치',
    step: 1,
    format: (v) => (v > 0 ? '+' : '') + v + '%',
  },
}
const arrows = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

const wrapYaw = (value) => ((((value + 180) % 360) + 360) % 360) - 180
const clampPitch = (value) => Math.max(-70, Math.min(70, value))
const pathMarkup = (paths) => paths.map((d) => `<path d="${esc(d)}"/>`).join('')
const handlePoint = (points, key) => points[key === 'head' ? 'nose' : key]

function rangeField(key) {
  const { label, step } = settings[key]
  const [min, max] = limits[key]
  return `<div class="figure-slider">
    <label for="figure-${key}">${label}</label><output for="figure-${key}" data-figure-value="${key}"></output>
    <input id="figure-${key}" name="${key}" type="range" min="${min}" max="${max}" step="${step}">
  </div>`
}

function presetCards() {
  return presets
    .map(({ id, name }) => {
      const rig = createRig(id)
      const paths = figurePaths(projectRig(rig), rig.build, 'skeleton')
      return `<button type="button" data-figure-preset="${esc(id)}" aria-pressed="false">
        <svg viewBox="${viewBox}" aria-hidden="true" fill="none" stroke="currentColor"
          stroke-width="12" stroke-linecap="round" stroke-linejoin="round">${pathMarkup(paths)}</svg>
        <span>${esc(name)}</span>
      </button>`
    })
    .join('')
}

function guideMarkup(p) {
  const line = (a, b, color) =>
    `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${color}"/>`
  return (
    line(p.leftShoulder, p.rightShoulder, '#007669') +
    line(p.leftHip, p.rightHip, '#c14a24') +
    `<g stroke-dasharray="6 4">${line(p.balance, p.ground, '#5940ac')}</g>
    <circle cx="${p.balance.x}" cy="${p.balance.y}" r="5" fill="#5940ac" stroke="white"/>`
  )
}

function bindLibrary(editor, current, restore) {
  const panel = editor.querySelector('#figure-library')
  const toggle = editor.querySelector('[data-figure-library]')
  const title = editor.querySelector('#figure-preset-title')
  const cards = editor.querySelector('.figure-preset-list')
  const field = panel.querySelector('input')
  const select = panel.querySelector('select')
  const save = panel.querySelector('[data-pose-save]')
  const load = panel.querySelector('[data-pose-load]')
  const remove = panel.querySelector('[data-pose-remove]')
  const status = panel.querySelector('[role=status]')
  let entries = [],
    confirming = false
  function message(text) {
    confirming = false
    remove.innerHTML = icon('Trash2', 15)
    remove.setAttribute('aria-label', '저장한 포즈 삭제')
    status.textContent = text
  }
  function refresh(key, text = '이 브라우저에 자세, 체형, 시점과 표시 방식을 저장해요.') {
    message(text)
    try {
      entries = listPoses()
    } catch {
      entries = []
      message('브라우저 저장소를 사용할 수 없어요.')
    }
    select.replaceChildren(...entries.map((p) => new Option(p.name, p.key)))
    if (!entries.length) select.add(new Option('저장한 포즈가 없어요', ''))
    if (key) select.value = key
    select.disabled = load.disabled = remove.disabled = !entries.length
  }
  toggle.onclick = () => {
    const open = panel.hidden
    panel.hidden = !open
    cards.hidden = open
    toggle.setAttribute('aria-expanded', String(open))
    toggle.innerHTML =
      icon(open ? 'PersonStanding' : 'FolderOpen', 15) + (open ? '기본 포즈' : '내 포즈')
    title.textContent = open ? '내 포즈' : '기본 포즈'
    if (open) refresh()
  }
  field.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault()
      save.click()
    }
  }
  save.onclick = () => {
    if (!field.value.trim()) {
      message('저장할 포즈 이름을 입력하세요.')
      field.focus()
      return
    }
    const { rig, mode } = current()
    try {
      const key = savePose(field.value, rig, mode)
      field.value = ''
      refresh(key, '내 포즈에 저장했어요.')
    } catch {
      message('저장하지 못했어요. 브라우저 저장 공간을 확인하세요.')
    }
  }
  select.onchange = () => message('불러와도 캔버스의 선은 그대로 남아요.')
  load.onclick = () => {
    const entry = entries[select.selectedIndex]
    restore(structuredClone(entry.rig), entry.mode)
    message('포즈를 불러왔어요. 수정한 뒤 새 이름으로 저장할 수 있어요.')
  }
  remove.onclick = () => {
    if (!confirming) {
      confirming = true
      remove.textContent = '삭제'
      remove.setAttribute('aria-label', '삭제 확인')
      status.textContent = '선택한 포즈를 지우려면 삭제를 한 번 더 누르세요.'
      return
    }
    try {
      deletePose(select.value)
      refresh(null, '저장한 포즈를 지웠어요.')
    } catch {
      message('포즈를 삭제하지 못했어요.')
    }
  }
}

export function openFigure({ modal, dialog, onApply }) {
  let rig = createRig()
  let mode = 'volume'
  let depthJoint = depthJoints[0]
  let drag
  let frame
  let paths
  let previewTimer
  let lastPreview = -Infinity
  let showGuides = false

  dialog(
    '인체 포즈 편집기',
    `<div class="figure-editor">
      <div class="figure-layout">
        <div class="figure-workspace">
          <div class="figure-stage-wrap">
            <svg class="figure-stage" viewBox="${viewBox}" role="group" aria-label="포즈 조작 화면"
              aria-describedby="figure-stage-help" tabindex="0">
              <g class="figure-mannequin" aria-hidden="true"></g>
              <g class="figure-guides" aria-hidden="true"></g>
              ${Object.entries(joints)
                .map(
                  ([
                    key,
                    name,
                  ]) => `<g class="figure-handle" data-joint="${key}" role="button" tabindex="0"
                    aria-label="${name}" aria-describedby="figure-joint-help">
                    <circle class="figure-handle-target" r="20"/>
                    <circle class="figure-handle-ring" r="12"/>
                    <circle class="figure-handle-dot" r="6"/>
                  </g>`,
                )
                .join('')}
            </svg>
            <button type="button" class="figure-front figure-guide-toggle" data-figure-guides
              aria-pressed="false" title="어깨선, 골반선, 무게중심 참고선 표시">${icon('PencilRuler', 16)}보조선</button>
            <button type="button" class="figure-front" data-figure-front title="정면 보기"
              aria-label="정면 보기">${icon('Focus', 16)}<span>정면</span></button>
            <p class="figure-stage-help" id="figure-stage-help">
              ${icon('Hand', 15)}<span>파란 점은 포즈, 빈 곳은 시점을 바꿔요.</span>
            </p>
            <p class="figure-visually-hidden" id="figure-joint-help">방향키로 위치를 조절할 수 있어요.</p>
          </div>
          <section class="figure-presets" aria-labelledby="figure-preset-title">
            <div class="figure-preset-heading">
              <h3 id="figure-preset-title">기본 포즈</h3>
              <button type="button" data-figure-library aria-expanded="false" aria-controls="figure-library">${icon('FolderOpen', 15)}내 포즈</button>
            </div>
            <div class="figure-preset-list">${presetCards()}</div>
            <div id="figure-library" hidden>
              <input name="poseName" type="text" maxlength="40" aria-label="포즈 이름" placeholder="포즈 이름">
              <button type="button" data-pose-save>${icon('Save', 14)}새로 저장</button>
              <select name="savedPose" aria-label="저장한 포즈"></select>
              <div class="figure-library-actions">
                <button type="button" data-pose-load>불러오기</button>
                <button type="button" data-pose-remove aria-label="저장한 포즈 삭제">${icon('Trash2', 15)}</button>
              </div>
              <p role="status"></p>
            </div>
          </section>
        </div>
        <div class="figure-sidebar" aria-label="포즈 설정" role="region">
          <nav class="figure-nav" aria-label="포즈 설정 바로가기">
            <button type="button" data-figure-jump="result">미리보기</button>
            <button type="button" data-figure-jump="camera">시점</button>
            <button type="button" data-figure-jump="build">체형</button>
            <button type="button" data-figure-jump="torso">몸통</button>
            <button type="button" data-figure-jump="depth">관절</button>
          </nav>
          <section class="figure-result" aria-labelledby="figure-result-title">
            <h3 id="figure-result-title">밑그림 미리보기</h3>
            <div class="figure-mode-list" role="group" aria-label="밑그림 표시 방식">
              ${Object.entries(modes)
                .map(
                  ([key, name]) => `<button type="button" data-figure-mode="${key}" aria-pressed="false"
                    >${name}</button>`,
                )
                .join('')}
            </div>
            <div class="figure-result-image">
              <svg viewBox="${viewBox}" role="img" aria-label="밑그림 미리보기" fill="none"
                stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"></svg>
            </div>
            <p class="figure-result-hint"></p>
          </section>
          <section class="figure-adjustments" aria-labelledby="figure-camera-title">
            <h3 id="figure-camera-title">${icon('Focus', 15)}시점</h3>
            ${rangeField('yaw')}${rangeField('pitch')}
          </section>
          <section class="figure-adjustments" aria-labelledby="figure-build-title">
            <h3 id="figure-build-title">${icon('Scaling', 15)}신체 비율</h3>
            ${rangeField('heads')}${rangeField('build')}
            ${rangeField('shoulderWidth')}${rangeField('hipWidth')}
            <p class="figure-result-hint" data-resize-hint role="status" hidden></p>
          </section>
          <section class="figure-adjustments" aria-labelledby="figure-torso-title">
            <h3 id="figure-torso-title">${icon('PersonStanding', 15)}몸통</h3>
            ${rangeField('lean')}${rangeField('tilt')}${rangeField('twist')}
          </section>
          <section class="figure-adjustments figure-depth" aria-labelledby="figure-depth-title">
            <div class="figure-depth-heading">
              <h3 id="figure-depth-title">${icon('Layers', 15)}관절 조절</h3>
              <select name="depthJoint" aria-label="깊이를 조절할 관절">
                ${depthJoints.map((key) => `<option value="${key}">${joints[key]}</option>`).join('')}
              </select>
            </div>
            ${rangeField('depth')}
            <div class="figure-depth-scale" aria-hidden="true"><span>멀리</span><span>가까이</span></div>
            ${rangeField('bend')}
            <div data-figure-hand>
              <h4>손 모양</h4>
              <div class="figure-mode-list" role="group" aria-label="손 모양">
              ${Object.entries(handShapes)
                .map(
                  ([id, name]) =>
                    `<button type="button" data-hand="${id}" aria-pressed="false">${name}</button>`,
                )
                .join('')}
              </div>
            </div>
            <div data-figure-foot hidden>
              ${rangeField('foot')}
              <label class="figure-pin"><input type="checkbox" name="pin">발목 위치 고정</label>
            </div>
          </section>
        </div>
      </div>
      <footer class="figure-footer">
        <button type="button" class="figure-reset" data-figure-reset>${icon('RotateCcw', 16)}포즈 초기화</button>
        <button type="button" class="primary figure-apply" data-figure-apply>
          캔버스에 추가${icon('ArrowRight', 17)}
        </button>
      </footer>
    </div>`,
  )

  const editor = modal.querySelector('.figure-editor')
  const stage = editor.querySelector('.figure-stage')
  const mannequin = stage.querySelector('.figure-mannequin')
  const handles = [...stage.querySelectorAll('[data-joint]')]
  const preview = editor.querySelector('.figure-result-image svg')
  const apply = editor.querySelector('[data-figure-apply]')
  const hint = editor.querySelector('.figure-result-hint')
  const ranges = [...editor.querySelectorAll('input[type="range"]')]
  const depthSelect = editor.querySelector('select[name="depthJoint"]')
  const modeButtons = editor.querySelectorAll('[data-figure-mode]')
  const presetButtons = editor.querySelectorAll('[data-figure-preset]')
  const handButtons = editor.querySelectorAll('[data-hand]')
  const pin = editor.querySelector('[name=pin]')
  const resizeHint = editor.querySelector('[data-resize-hint]')
  const guides = stage.querySelector('.figure-guides')
  const guideToggle = editor.querySelector('[data-figure-guides]')
  const help = editor.querySelector('.figure-stage-help span')
  const defaultHelp = help.textContent

  function updatePreview(points) {
    clearTimeout(previewTimer)
    previewTimer = undefined
    lastPreview = performance.now()
    paths = figurePaths(points, rig.build, mode)
    apply.disabled = !paths.length
    hint.textContent = !paths.length
      ? '자세나 시점을 조금 바꿔 보세요.'
      : '캔버스에 추가하면 일반 밑그림 선으로 바뀌어요.'
    preview.innerHTML = pathMarkup(paths)
    preview.setAttribute('aria-label', `${modes[mode]} 밑그림 미리보기`)
  }

  function paint() {
    const points = projectRig(rig, showGuides)
    mannequin.innerHTML = figurePreview(points, rig.build)
    guides.innerHTML = showGuides ? guideMarkup(points) : ''
    guideToggle.setAttribute('aria-pressed', String(showGuides))
    help.textContent = showGuides ? '초록 어깨선 · 주황 골반선 · 보라 무게중심 추정선' : defaultHelp
    for (const handle of handles) {
      const key = handle.dataset.joint
      const { x, y } = handlePoint(points, key)
      handle.setAttribute('transform', `translate(${x} ${y})`)
      handle.classList.toggle('selected', key === depthJoint)
      handle.classList.toggle('pinned', !!rig.pinned[key])
    }
    // Only the inset needs Paper.js boolean operations. Keep the stage at full speed.
    const wait = lastPreview + 100 - performance.now()
    if (mode === 'skeleton' || wait <= 0) updatePreview(points)
    else if (previewTimer === undefined) {
      previewTimer = setTimeout(() => {
        if (editor.isConnected && modal.open) updatePreview(projectRig(rig))
      }, wait)
    }
    syncControls()
  }

  function syncControls() {
    const ankle = depthJoint.endsWith('Ankle')
    editor.querySelector('[data-figure-hand]').hidden = ankle
    editor.querySelector('[data-figure-foot]').hidden = !ankle
    editor.querySelector('[for=figure-bend]').textContent = ankle ? '무릎 방향' : '팔꿈치 방향'
    pin.checked = !!rig.pinned[depthJoint]
    for (const button of handButtons)
      button.setAttribute('aria-pressed', String(button.dataset.hand === rig.hands[depthJoint]))
    const values = {
      depth: Math.round(getDepth(rig, depthJoint)),
      bend: rig.bends[depthJoint],
      foot: rig.feet[depthJoint] ?? 0,
    }
    for (const range of ranges) {
      const { name } = range
      range.disabled = name === 'depth' && pin.checked
      range.value = values[name] ?? rig[name]
      const [min, max] = limits[name]
      const { format } = settings[name]
      const value = range.valueAsNumber
      const valueText = format(value)
      range.style.setProperty('--p', (100 * (value - min)) / (max - min) + '%')
      range.setAttribute('aria-valuetext', valueText)
      editor.querySelector(`[data-figure-value="${name}"]`).textContent = valueText
    }
    depthSelect.value = depthJoint
    for (const button of modeButtons)
      button.setAttribute('aria-pressed', String(button.dataset.figureMode === mode))
    for (const button of presetButtons)
      button.setAttribute('aria-pressed', String(button.dataset.figurePreset === rig.preset))
  }

  function schedulePaint() {
    if (frame !== undefined) return
    frame = requestAnimationFrame(() => {
      frame = undefined
      if (editor.isConnected && modal.open) paint()
    })
  }

  function chooseJoint(key) {
    if (!depthJoints.includes(key) || depthJoint === key) return
    depthJoint = key
    // An immediate keyboard edit must reach the newly selected limb even
    // if the next animation frame has not run yet.
    syncControls()
  }

  function dotFromPointer(event) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(stage.getScreenCTM().inverse())
  }

  stage.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag) return
    const handle = event.target.closest('[data-joint]')
    const key = handle?.dataset.joint
    drag = { pointerId: event.pointerId, key }
    if (key) {
      chooseJoint(key)
      handle.focus({ preventScroll: true })
      const { x, y } = dotFromPointer(event)
      const target = handlePoint(projectRig(rig), key)
      drag.offsetX = target.x - x
      drag.offsetY = target.y - y
      schedulePaint()
    } else {
      stage.focus({ preventScroll: true })
      drag.x = event.clientX
      drag.y = event.clientY
      drag.yaw = rig.yaw
      drag.pitch = rig.pitch
    }
    event.preventDefault()
    stage.setPointerCapture(event.pointerId)
    stage.dataset.drag = key ? 'joint' : 'rotate'
  })
  stage.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.pointerId) return
    if (drag.key) {
      const { x, y } = dotFromPointer(event)
      moveJoint(rig, drag.key, x + drag.offsetX, y + drag.offsetY)
    } else {
      rig.yaw = wrapYaw(Math.round(drag.yaw + (event.clientX - drag.x) * 0.6))
      rig.pitch = clampPitch(Math.round(drag.pitch - (event.clientY - drag.y) * 0.45))
    }
    schedulePaint()
  })
  function endDrag(event) {
    if (event.pointerId !== drag?.pointerId) return
    drag = undefined
    delete stage.dataset.drag
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    stage.addEventListener(type, endDrag)

  stage.addEventListener('keydown', (event) => {
    const key = event.target.dataset.joint
    if (key && ['Enter', ' '].includes(event.key)) {
      event.preventDefault()
      chooseJoint(key)
      schedulePaint()
      return
    }
    if (!Object.hasOwn(arrows, event.key)) return
    event.preventDefault()
    const [dx, dy] = arrows[event.key]
    if (key) {
      chooseJoint(key)
      const { x, y } = handlePoint(projectRig(rig), key)
      const step = event.shiftKey ? 12 : 3
      moveJoint(rig, key, x + dx * step, y + dy * step)
    } else {
      const step = event.shiftKey ? 15 : 4
      rig.yaw = wrapYaw(rig.yaw + dx * step)
      rig.pitch = clampPitch(rig.pitch - dy * step)
    }
    schedulePaint()
  })

  for (const range of ranges)
    range.oninput = () => {
      const { name, valueAsNumber: value } = range
      if (name === 'depth') setDepth(rig, depthJoint, value)
      else if (name === 'bend') rig.bends[depthJoint] = value
      else if (name === 'foot') rig.feet[depthJoint] = value
      else if (['heads', 'build', 'hipWidth'].includes(name)) {
        resizeHint.hidden = resizeRig(rig, name, value)
        resizeHint.textContent = '다리가 닿지 않아요. 발목 고정을 풀고 조절하세요.'
      } else rig[name] = value
      schedulePaint()
    }
  pin.onchange = () => {
    rig.pinned[depthJoint] = pin.checked
    resizeHint.hidden = true
    schedulePaint()
  }
  for (const button of handButtons)
    button.onclick = () => {
      rig.hands[depthJoint] = button.dataset.hand
      schedulePaint()
    }
  guideToggle.onclick = () => {
    showGuides = !showGuides
    schedulePaint()
  }
  for (const button of editor.querySelectorAll('[data-figure-jump]'))
    button.onclick = () => {
      const section = editor
        .querySelector('#figure-' + button.dataset.figureJump + '-title')
        .closest('section')
      section.scrollIntoView({ block: 'start' })
    }
  function restore(next, nextMode = mode) {
    rig = next
    mode = nextMode
    resizeHint.hidden = true
    lastPreview = -Infinity
    schedulePaint()
  }
  bindLibrary(editor, () => ({ rig, mode }), restore)
  depthSelect.onchange = () => {
    chooseJoint(depthSelect.value)
    schedulePaint()
  }
  for (const button of presetButtons)
    button.onclick = () => {
      const { heads, build, shoulderWidth, hipWidth } = rig
      restore({ ...createRig(button.dataset.figurePreset), heads, build, shoulderWidth, hipWidth })
    }
  for (const button of modeButtons)
    button.onclick = () => {
      mode = button.dataset.figureMode
      lastPreview = -Infinity
      schedulePaint()
    }
  editor.querySelector('[data-figure-reset]').onclick = () => {
    restore(createRig(rig.preset))
  }
  editor.querySelector('[data-figure-front]').onclick = () => {
    rig.yaw = 0
    rig.pitch = 0
    schedulePaint()
  }
  apply.onclick = () => {
    // Flush a pending pointer or keyboard change before using the preview paths.
    if (frame !== undefined || previewTimer !== undefined) {
      cancelAnimationFrame(frame)
      frame = undefined
      updatePreview(projectRig(rig))
    }
    if (!paths.length) return
    onApply({ dividers: paths, size })
  }
  paint()
}
