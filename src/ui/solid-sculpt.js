import { mirrorCursor, penStrength, startStroke } from '../solid/sculpt.js'
import { projectPoint } from '../solid/project.js'
import { types } from '../solid/scene.js'

const brushes = {
  pull: [
    '당기기',
    '표면을 잡아 원하는 방향으로 끌어 늘려요.',
    'M3 27Q16 26 17 16T31 6Q25 18 32 27M16 5H8v8M8 5l7 7',
  ],
  inflate: [
    '부풀리기',
    '표면을 바깥으로 도톰하게 올려요.',
    'M2 27C10 27 10 17 18 17S26 27 34 27M18 12V3m-5 5 5-5 5 5',
  ],
  press: [
    '누르기',
    '표면을 안쪽으로 눌러 홈을 만들어요.',
    'M2 18C10 18 10 28 18 28S26 18 34 18M18 5v12m-5-5 5 5 5-5',
  ],
  smooth: [
    '문지르기',
    '주변의 울퉁불퉁한 부분을 매끈하게 펴요.',
    'M2 26Q10 20 18 24T34 25M6 11h24m-19-5-5 5 5 5m14-10 5 5-5 5',
  ],
  protect: ['보호 칠하기', '청록색으로 칠한 부분은 브러시와 표면 정리에서 보호돼요.'],
  erase: ['보호 지우기', '다시 다듬을 곳을 문질러 보호를 풀어요.'],
}

function slider(name, label, min, max, value, unit = '%') {
  return `<div class="solid-slider">
    <label for="solid-${name}">${label}</label>
    <input type="range" id="solid-${name}" name="${name}" min="${min}" max="${max}" value="${value}" data-unit="${unit}">
    <output for="solid-${name}"></output>
  </div>`
}

export function sculptPanel() {
  return `<section data-solid-panel="sculpt" hidden>
    <div data-solid-prep>
      <h3>찰흙으로 합치기</h3>
      <p>조립한 도형 전체를 조각할 수 있는 표면으로 바꿔요. 연결할 도형은 먼저 맞닿거나 겹치게 놓으세요.</p>
      <label class="solid-check"><input type="checkbox" name="hardMerge">이음새를 둥글리지 않고 합치기</label>
      ${slider('blend', '이음새 둥글기', 0, 100, 50)}
      <details class="solid-cutters">
        <summary>빼기 도형 선택 <span></span></summary>
        <p>체크한 도형과 겹치는 부분을 몸체에서 깎아내요. 몸체는 하나 이상 남겨 주세요.</p>
        <div></div>
      </details>
      <button type="button" data-solid-merge>조각 시작</button>
      <p data-solid-prep-help></p>
    </div>
    <div data-solid-skin hidden>
      <div class="solid-pose-switch solid-row" hidden>
        <button type="button" data-solid-rest>표면 다듬기</button>
        <button type="button" data-solid-pose>관절 자세</button>
      </div>
      <div data-solid-pose-panel hidden>
        <h3>움직일 관절</h3>
        <select name="poseJoint" aria-label="움직일 관절"></select>
        <p>표시된 관절을 중심으로 연결된 부위를 돌려요.</p>
        <p role="status" data-solid-pose-warning hidden></p>
        ${['X', 'Y', 'Z'].map((axis) => slider('pose' + axis, axis + '축 회전', -180, 180, 0, '°')).join('')}
        <div class="solid-row solid-pose-reset">
          <button type="button" data-solid-reset-joint>이 관절 초기화</button>
          <button type="button" data-solid-reset-pose>전체 자세 초기화</button>
        </div>
        <p>표면 다듬기로 돌아가면 조각할 때의 자세가 보여요. 관절 자세를 다시 열면 조정한 각도가 적용돼요.</p>
      </div>
      <div data-solid-brushes hidden>
      <h3>조각 브러시</h3>
      <div class="solid-palette" role="group" aria-label="조각 브러시">
        ${Object.entries(brushes)
          .filter(([, data]) => data[2])
          .map(
            ([key, [name, hint, path]]) => `
          <button type="button" data-solid-brush="${key}" title="${hint}">
          <svg viewBox="0 0 36 36" aria-hidden="true"><path d="${path}"/></svg>${name}</button>`,
          )
          .join('')}
      </div>
      <p data-solid-brush-hint></p>
      ${slider('radius', '반경', 6, 110, 32, '')}
      ${slider('strength', '강도', 5, 100, 65)}
      ${slider('falloff', '가장자리 감쇠', 10, 100, 85)}
      <div class="solid-row solid-brush-options">
        <label><input type="checkbox" name="sculptSymmetry">좌우 대칭</label>
        <label><input type="checkbox" name="penPressure" checked>펜 필압</label>
      </div>
      <div class="solid-row solid-mask">
        <button type="button" data-solid-brush="protect">보호 칠하기</button>
        <button type="button" data-solid-brush="erase">보호 지우기</button>
        <button type="button" data-solid-unmask>전체 해제</button>
      </div>
      <div class="solid-row solid-refine">
        <button type="button" data-solid-refine>표면 정리</button>
        <p>늘어난 곳을 나눠 고르게 다듬어요.</p>
      </div>
      </div>
      <h3>조립 원본</h3>
      <p>내 모형에 저장하면 조각 결과와 조립 원본을 함께 보관할 수 있어요. 원본으로 돌아가면 조각한 부분은 사라져요.</p>
      <button type="button" data-solid-revert>조립 원본으로 돌아가기</button>
    </div>
  </section>`
}

export function bindSculpt(editor, stage) {
  const panel = editor.querySelector('[data-solid-panel=sculpt]')
  const cursor = editor.querySelector('.solid-cursor')
  const ghost = editor.querySelector('.solid-mirror-cursor')
  const controls = panel.querySelectorAll('input[type=range]')
  const pressure = panel.querySelector('[name=penPressure]')
  const hard = panel.querySelector('[name=hardMerge]')
  const joint = panel.querySelector('[name=poseJoint]')
  const cutters = panel.querySelector('.solid-cutters')
  const bladeList = cutters.querySelector('div')
  const chosen = () => [...bladeList.querySelectorAll('input:checked')].map((input) => input.value)
  const updateCount = () => {
    const count = chosen().length
    cutters.querySelector('span').textContent = count ? count + '개' : ''
  }
  bladeList.onchange = updateCount
  hard.onchange = () => (panel.querySelector('[name=blend]').disabled = hard.checked)
  const values = {}
  let brush, modelKey, savedCutters
  function updateControl(input) {
    const { name, valueAsNumber: n, min, max } = input
    if (!name.startsWith('pose')) values[name] = name === 'radius' ? n : n / 100
    const text = n + input.dataset.unit
    input.nextElementSibling.textContent = text
    input.setAttribute('aria-valuetext', text)
    input.style.setProperty('--p', (100 * (n - min)) / (max - min) + '%')
  }
  for (const input of controls) {
    input.oninput = () => updateControl(input)
    input.oninput()
  }
  const buttons = panel.querySelectorAll('[data-solid-brush]')
  for (const button of buttons)
    button.onclick = () => {
      brush = button.dataset.solidBrush
      const masking = !brushes[brush][2]
      cursor.classList.toggle('solid-mask-cursor', masking)
      for (const name of ['strength', 'falloff', 'penPressure'])
        panel.querySelector('[name=' + name + ']').disabled = masking
      for (const el of buttons) el.setAttribute('aria-pressed', String(el === button))
      panel.querySelector('[data-solid-brush-hint]').textContent = brushes[brush][1]
    }
  buttons[0].click()
  const hide = () => {
    cursor.hidden = true
    ghost.hidden = true
  }
  stage.onpointerleave = hide
  function active() {
    return !panel.hidden && !panel.querySelector('[data-solid-brushes]').hidden
  }
  return {
    active,
    hide,
    values,
    joint,
    chosen,
    get blend() {
      return hard.checked ? 0 : values.blend
    },
    marker(body, view) {
      const warning = panel.querySelector('[data-solid-pose-warning]')
      const reason = body?.item.sculpt.poseWarning
      warning.hidden = !reason
      if (reason) warning.textContent = reason + ' 원래 표면을 관절에 맞춰 늘려 표시해요.'
      const pivot = body?.item.sculpt.pivots?.[joint.value]
      if (!pivot || panel.hidden) return ''
      const [x, y] = projectPoint(pivot, view)
      return `<g data-solid-pivot="" pointer-events="none" transform="translate(${x} ${y})" stroke="#fff" stroke-width="2" fill="#5655d5"><circle r="8"/><path d="M-4 0H4M0 -4V4"/></g>`
    },
    sync(scene) {
      const ready = !!scene.sculpt
      const posing = !!scene.sculpt?.posing
      const key =
        scene.items.map((item) => item.id).join(',') + '|' + scene.joints.map((j) => j.child).join(',')
      if (modelKey !== key) {
        modelKey = key
        const kept = new Set(scene.sculpt?.cutters ?? chosen())
        const labels = new Map()
        bladeList.replaceChildren(
          ...scene.items.map((item, i) => {
            const name = i + 1 + ' ' + (item.part || types[item.type])
            labels.set(item.id, name)
            const label = document.createElement('label'),
              input = document.createElement('input')
            input.type = 'checkbox'
            input.value = item.id
            input.checked = scene.items.length > 1 && kept.has(item.id)
            label.append(input, name)
            return label
          }),
        )
        joint.replaceChildren(
          ...scene.joints.map(
            (j, i) => new Option(labels.get(j.child) + ' · ' + labels.get(j.parent) + '에 연결', i),
          ),
        )
        cutters.hidden = scene.items.length < 2
        updateCount()
      }
      if (ready && savedCutters !== scene.sculpt.cutters) {
        savedCutters = scene.sculpt.cutters
        hard.checked = scene.sculpt.blend === 0
        hard.onchange()
        const blend = panel.querySelector('[name=blend]')
        if (!hard.checked) {
          blend.value = scene.sculpt.blend * 100
          updateControl(blend)
        }
        for (const input of bladeList.querySelectorAll('input'))
          input.checked = savedCutters.includes(input.value)
        updateCount()
      }
      panel.querySelector('[data-solid-skin]').hidden = !ready
      panel.querySelector('.solid-pose-switch').hidden = !scene.joints.length
      panel.querySelector('[data-solid-pose]').setAttribute('aria-pressed', String(posing))
      panel.querySelector('[data-solid-rest]').setAttribute('aria-pressed', String(!posing))
      panel.querySelector('[data-solid-pose-panel]').hidden = !posing
      panel.querySelector('[name=sculptSymmetry]').checked = !!scene.sculpt?.symmetry
      panel.querySelector('[data-solid-unmask]').disabled = !scene.sculpt?.mask
      if (posing) {
        const angles = scene.sculpt.pose[joint.value]
        panel.querySelectorAll('[data-solid-pose-panel] input').forEach((input, i) => {
          input.value = angles[i]
          updateControl(input)
        })
      }
      panel.querySelector('[data-solid-prep]').hidden = ready
      panel.querySelector('[data-solid-brushes]').hidden = !ready || posing
      panel.querySelector('[data-solid-merge]').disabled = !scene.items.length
      panel.querySelector('[data-solid-prep-help]').textContent = scene.items.length
        ? '가는 부분과 날카로운 모서리는 둥글어질 수 있어요. 실행 취소로 조립 상태를 복원할 수 있어요.'
        : '조립에서 도형을 먼저 추가하세요.'
      stage.classList.toggle('solid-clay', ready)
      stage.classList.toggle('solid-painting', active())
      if (!active()) hide()
    },
    point(event, body, view) {
      const matrix = stage.getScreenCTM()
      const pos = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
      const box = stage.getBoundingClientRect()
      const radius = values.radius * matrix.a
      const twin = mirrorCursor(body, view, pos.x, pos.y, values.radius)
      ghost.hidden = !twin
      if (twin) {
        const pt = new DOMPoint(twin.x, twin.y).matrixTransform(matrix)
        Object.assign(ghost.style, {
          left: pt.x - box.left + 'px',
          top: pt.y - box.top + 'px',
          width: twin.radius * matrix.a * 2 + 'px',
          height: twin.radius * matrix.a * 2 + 'px',
        })
      }
      cursor.hidden = false
      Object.assign(cursor.style, {
        left: event.clientX - box.left + 'px',
        top: event.clientY - box.top + 'px',
        width: radius * 2 + 'px',
        height: radius * 2 + 'px',
      })
      return { x: pos.x, y: pos.y, force: penStrength(event, pressure.checked) }
    },
    begin(body, view, pos) {
      return startStroke(body, view, pos.x, pos.y, { brush, ...values }, pos.force)
    },
  }
}
