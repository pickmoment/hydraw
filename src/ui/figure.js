import { createRig, getDepth, moveJoint, presets, projectRig, setDepth } from '../figure/rig.js'
import { figurePaths, figurePreview } from '../figure/render.js'
import { escape as esc } from '../shared/escape.js'
import { icon } from './icons.js'

const viewBox = '0 0 520 600'
const modes = { skeleton: '골격', volume: '덩어리', outline: '윤곽' }
const joints = {
  head: '머리 방향',
  leftWrist: '왼쪽 손목',
  rightWrist: '오른쪽 손목',
  leftAnkle: '왼쪽 발목',
  rightAnkle: '오른쪽 발목',
}
const depthJoints = Object.keys(joints).filter((key) => key !== 'head')
const settings = {
  yaw: { label: '좌우 회전', min: -180, max: 180, step: 1, format: (v) => v + '°' },
  pitch: { label: '상하 회전', min: -70, max: 70, step: 1, format: (v) => v + '°' },
  heads: { label: '등신', min: 4, max: 9, step: 0.1, format: (v) => v + '등신' },
  build: { label: '체격', min: 0.7, max: 1.4, step: 0.01, format: (v) => Math.round(v * 100) + '%' },
  depth: {
    label: '앞뒤 위치',
    min: -100,
    max: 100,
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
  const { label, min, max, step } = settings[key]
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

export function openFigure({ modal, dialog, initial, onApply }) {
  let rig = initial ? structuredClone(initial.rig) : createRig()
  let mode = Object.hasOwn(modes, initial?.mode) ? initial.mode : 'volume'
  let depthJoint = depthJoints[0]
  let drag
  let frame
  let paths

  dialog(
    '인체 포즈 편집기',
    `<div class="figure-editor">
      <div class="figure-layout">
        <div class="figure-workspace">
          <div class="figure-stage-wrap">
            <svg class="figure-stage" viewBox="${viewBox}" role="group" aria-label="포즈 조작 화면"
              aria-describedby="figure-stage-help" tabindex="0">
              <g class="figure-mannequin" aria-hidden="true"></g>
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
            <button type="button" class="figure-front" data-figure-front title="정면 보기"
              aria-label="정면 보기">${icon('Focus', 16)}<span>정면</span></button>
            <p class="figure-stage-help" id="figure-stage-help">
              ${icon('Hand', 15)}<span>파란 점은 포즈, 빈 곳은 시점을 바꿔요.</span>
            </p>
            <p class="figure-visually-hidden" id="figure-joint-help">방향키로 위치를 조절할 수 있어요.</p>
          </div>
          <section class="figure-presets" aria-labelledby="figure-preset-title">
            <h3 id="figure-preset-title">기본 포즈</h3>
            <div class="figure-preset-list">${presetCards()}</div>
          </section>
        </div>
        <div class="figure-sidebar">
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
            <p class="figure-result-hint">윤곽만 채우기 경계로 쓰여요.</p>
          </section>
          <section class="figure-adjustments" aria-labelledby="figure-camera-title">
            <h3 id="figure-camera-title">${icon('Focus', 15)}시점</h3>
            ${rangeField('yaw')}${rangeField('pitch')}
          </section>
          <section class="figure-adjustments" aria-labelledby="figure-build-title">
            <h3 id="figure-build-title">${icon('Scaling', 15)}신체 비율</h3>
            ${rangeField('heads')}${rangeField('build')}
          </section>
          <section class="figure-adjustments figure-depth" aria-labelledby="figure-depth-title">
            <div class="figure-depth-heading">
              <h3 id="figure-depth-title">${icon('Layers', 15)}관절 깊이</h3>
              <select name="depthJoint" aria-label="깊이를 조절할 관절">
                ${depthJoints.map((key) => `<option value="${key}">${joints[key]}</option>`).join('')}
              </select>
            </div>
            ${rangeField('depth')}
            <div class="figure-depth-scale" aria-hidden="true"><span>멀리</span><span>가까이</span></div>
          </section>
        </div>
      </div>
      <footer class="figure-footer">
        <button type="button" class="figure-reset" data-figure-reset>${icon('RotateCcw', 16)}포즈 초기화</button>
        <button type="button" class="primary figure-apply" data-figure-apply>
          ${initial ? '포즈 적용' : '캔버스에 추가'}${icon(initial ? 'Check' : 'ArrowRight', 17)}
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

  function paint() {
    const points = projectRig(rig)
    mannequin.innerHTML = figurePreview(points, rig.build)
    for (const handle of handles) {
      const key = handle.dataset.joint
      const { x, y } = handlePoint(points, key)
      handle.setAttribute('transform', `translate(${x} ${y})`)
      handle.classList.toggle('selected', key === depthJoint)
    }
    paths = figurePaths(points, rig.build, mode)
    apply.disabled = !paths.length
    hint.textContent = paths.length ? '윤곽만 채우기 경계로 쓰여요.' : '자세나 시점을 조금 바꿔 보세요.'
    preview.innerHTML = pathMarkup(paths)
    preview.setAttribute('aria-label', `${modes[mode]} 밑그림 미리보기`)
    for (const range of ranges) {
      const { name } = range
      range.value = name === 'depth' ? Math.round(getDepth(rig, depthJoint)) : rig[name]
      const { min, max, format } = settings[name]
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
    if (depthJoints.includes(key)) depthJoint = key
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
      if (range.name === 'depth') setDepth(rig, depthJoint, range.valueAsNumber)
      else rig[range.name] = range.valueAsNumber
      schedulePaint()
    }
  depthSelect.onchange = () => {
    depthJoint = depthSelect.value
    schedulePaint()
  }
  for (const button of presetButtons)
    button.onclick = () => {
      rig = { ...createRig(button.dataset.figurePreset), heads: rig.heads, build: rig.build }
      schedulePaint()
    }
  for (const button of modeButtons)
    button.onclick = () => {
      mode = button.dataset.figureMode
      schedulePaint()
    }
  editor.querySelector('[data-figure-reset]').onclick = () => {
    rig = createRig(rig.preset)
    schedulePaint()
  }
  editor.querySelector('[data-figure-front]').onclick = () => {
    rig.yaw = 0
    rig.pitch = 0
    schedulePaint()
  }
  apply.onclick = () => {
    // Flush a pending pointer or keyboard change before using the preview paths.
    if (frame !== undefined) {
      cancelAnimationFrame(frame)
      frame = undefined
      paint()
    }
    if (!paths.length) return
    onApply({ rig, mode, paths })
    modal.close()
  }
  paint()
}
