import { maxSide } from '../shared/dimensions.js'
import { jumpLift, maxPoints, presets, progress, validNodeEase, bezierCoordinate } from './easing.js'

export function easingField(name, label) {
  return `<div class="timing">
    <label>${label}<select name="${name}">
      ${Object.entries(presets)
        .map(
          ([key, [title]]) =>
            `<option value="${key}">${key === 'hold' && name === 'mode' ? '끄기 · 앞 그림 유지' : title}</option>`,
        )
        .join('')}
      <option value="segments">직접 조절 · 꺾은선</option>
      <option value="custom">직접 조절 · 베지어 곡선</option>
      ${name === 'mode' ? '<option value="jump">도약 · 위로 뛰기</option><option value="step">순간 이동</option>' : ''}
    </select></label>
    ${
      name === 'mode'
        ? `<div class="timing-jump" hidden>
      <label>도약 높이(px)<input type="number" min="0.001" max="${maxSide}" step="any" required></label>
      <div class="small">이 레이어의 그림이 함께 뛰어요. 제자리에서 뛰려면 끝 셀을 그대로 두고, 앞으로 뛰려면 옆으로 옮기세요.</div>
    </div>
    <div class="timing-step" hidden>
      <label>이동 시점(%)<input name="stepAt" type="number" min="0.1" max="100" step="0.1" required></label>
      <div class="small">끝 셀에서 그림을 도착할 곳으로 옮기세요. 설정한 시점에 끝 셀로 바뀌고 새 요소도 한 번에 나타나요.</div>
    </div>`
        : ''
    }
    <div class="timing-curve" hidden>
      <div class="timing-tools small">
        <span aria-live="polite"></span>
        <button type="button" class="soft" data-add>＋ 점 추가</button>
        <button type="button" class="soft" data-remove></button>
      </div>
      <div class="timing-graph">
      <svg viewBox="-14 -14 328 128" aria-label="시간에 따른 진행률 곡선">
        <path d="M0 0H300V100H0Z M0 50H300 M75 0V100 M150 0V100 M225 0V100" stroke="var(--line)"/>
        <path data-arms stroke="var(--gray)" stroke-dasharray="4 3"/>
        <path data-curve stroke="var(--blue)" stroke-width="3"/>
        <g></g>
      </svg>
      <div class="timing-points"></div>
      <div class="small">가로는 시간(%), 세로는 진행률(%)이에요. 빈 곳을 눌러 점을 추가하고, 점을 끌거나 값을 입력하세요.</div>
      <div class="timing-order small" hidden>점을 추가하려면 시간 1을 시간 2 이하로 맞춰 주세요.</div>
      <div class="timing-lines small" hidden>
        수평이면 멈추고, 수직이면 순간 이동해요. 선이 내려가면 되돌아가요.
      </div>
      </div>
    </div>
    <div class="timing-test">
      <div class="timing-dots" aria-hidden="true">${'<i></i>'.repeat(13)}<b></b></div>
      <div class="line small"><span></span><button type="button" class="soft">1초 미리보기</button></div>
    </div>
  </div>`
}

const percent = (n) => Math.round(n * 1000) / 10
const fraction = (el) => Math.round(el.valueAsNumber * 10) / 1000
const signal = (el) => el.dispatchEvent(new Event('input', { bubbles: true }))

function curvePath(points, path, segments) {
  if (segments) return `M0 100L${path.join(' ')} 300 0`
  if (path.length <= 2) return `M0 100${path.length === 1 ? 'Q' : 'C'}${path.join(' ')} 300 0`
  // SVG only has native quadratic and cubic commands. Sample both axes
  // parametrically so even steep tangents remain visible.
  const work = []
  let d = 'M0 100'
  for (let i = 1; i <= 128; i++) {
    const x = bezierCoordinate(points, 0, i / 128, work)
    const y = bezierCoordinate(points, 1, i / 128, work)
    d += `L${(300 * x).toFixed(2)} ${(100 - 100 * y).toFixed(2)}`
  }
  return d
}

function bindPoints(panel, select) {
  const graph = panel.querySelector('.timing-graph')
  const svg = panel.querySelector('svg')
  const fields = panel.querySelector('.timing-points')
  const add = panel.querySelector('[data-add]')
  const remove = panel.querySelector('[data-remove]')
  const order = panel.querySelector('.timing-order')
  let inputs = [],
    handles = [],
    active = 0
  const points = () => inputs.map(fraction)
  const ordered = () => select.value === 'segments' || handles.length > 2

  function choose(index) {
    active = index
    remove.textContent = `${index + 1}번 점 삭제`
    handles.forEach((el, i) => el.classList.toggle('selected', i === index))
    inputs.forEach((el, i) => el.parentElement.classList.toggle('selected', i >> 1 === index))
    const label = inputs[2 * index].parentElement
    if (
      label.offsetTop < fields.scrollTop ||
      label.offsetTop + label.offsetHeight > fields.scrollTop + fields.clientHeight
    )
      fields.scrollTop = label.offsetTop
  }
  function set(values, index = 0) {
    svg.querySelector('g').innerHTML = '<circle r="8"/>'.repeat(values.length / 2)
    handles = [...svg.querySelectorAll('circle')]
    fields.innerHTML = values
      .map(
        (_, i) =>
          `<label>${i % 2 ? '진행' : '시간'} ${1 + (i >> 1)}<input type="number" min="0" max="100" step="0.1" required></label>`,
      )
      .join('')
    inputs = [...fields.querySelectorAll('input')]
    inputs.forEach((el, i) => {
      el.value = percent(values[i])
      el.onfocus = () => choose(i >> 1)
    })
    if (handles.length) choose(index)
  }
  function refresh() {
    const linear = select.value === 'linear'
    graph.hidden = remove.hidden = !['segments', 'custom'].includes(select.value)
    panel.hidden = !linear && graph.hidden
    if (!graph.hidden && !handles.length) set([0.42, 0, 0.58, 1])
    for (const el of inputs) el.disabled = graph.hidden
    panel.querySelector('.timing-lines').hidden = select.value !== 'segments'
    panel.querySelector('span').textContent = `제어점 ${linear ? 0 : handles.length} / ${maxPoints}`
    if (linear) add.disabled = false
  }
  function draw(value) {
    if (graph.hidden) return
    const segments = value.type === 'segments'
    const coords = segments ? value.points : value
    for (let i = 2; i < coords.length; i += 2) {
      inputs[i].setCustomValidity(
        ordered() && coords[i] < coords[i - 2] ? '앞 점과 같거나 더 늦은 시간을 입력하세요.' : '',
      )
    }
    order.hidden = ordered() || !(coords[0] > coords[2])
    const valid = validNodeEase(value)
    add.disabled = handles.length >= maxPoints || !order.hidden || !valid
    if (!valid) return
    const path = handles.map((el, i) => {
      const x = coords[2 * i] * 300,
        y = 100 - coords[2 * i + 1] * 100
      el.setAttribute('cx', x)
      el.setAttribute('cy', y)
      return x + ' ' + y
    })
    svg.querySelector('[data-arms]').setAttribute('d', segments ? '' : `M0 100L${path.join(' ')} 300 0`)
    svg.querySelector('[data-curve]').setAttribute('d', curvePath(coords, path, segments))
  }
  function insert(x, y) {
    if (add.disabled) return
    const p = select.value === 'linear' ? [] : points()
    if (select.value === 'linear') select.value = 'segments'
    let at = 0
    if (x === undefined) {
      // Split the longest time interval, keeping all existing handles in place.
      let longest = -1
      for (let i = 0; i <= p.length; i += 2) {
        const gap = (p[i] ?? 1) - (p[i - 2] ?? 0)
        if (gap > longest) {
          longest = gap
          at = i
        }
      }
      x = ((p[at - 2] ?? 0) + (p[at] ?? 1)) / 2
      y = ((p[at - 1] ?? 0) + (p[at + 1] ?? 1)) / 2
    } else {
      while (at < p.length && p[at] <= x) at += 2
    }
    p.splice(at, 0, x, y)
    set(p, at / 2)
    signal(select)
  }
  add.onclick = () => insert()
  remove.onclick = () => {
    const p = points()
    p.splice(2 * active, 2)
    set(p, Math.min(active, p.length / 2 - 1))
    if (!p.length) select.value = 'linear'
    signal(select)
  }
  function position(e) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse())
    const clamp = (v) => Math.max(0, Math.min(1, v))
    return [clamp(p.x / 300), clamp(1 - p.y / 100)]
  }
  svg.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return
    const i = handles.indexOf(e.target)
    if (i < 0) {
      if (add.disabled) return
      insert(...position(e))
    } else choose(i)
    svg.setPointerCapture(e.pointerId)
  }
  svg.onpointermove = (e) => {
    if (!svg.hasPointerCapture(e.pointerId)) return
    const [x, y] = position(e)
    const i = 2 * active
    inputs[i].value = ordered()
      ? Math.max(+(inputs[i - 2]?.value ?? 0), Math.min(+(inputs[i + 2]?.value ?? 100), percent(x)))
      : percent(x)
    inputs[i + 1].value = percent(y)
    signal(inputs[i])
  }
  return { points, set, refresh, draw }
}

export function bindEasing(select, defaultHeight) {
  const root = select.closest('.timing')
  const panel = root.querySelector('.timing-curve')
  const curve = bindPoints(panel, select)
  const jump = root.querySelector('.timing-jump')
  const height = jump?.querySelector('input')
  const step = root.querySelector('.timing-step')
  const at = step?.querySelector('input')
  const dots = root.querySelector('.timing-dots')
  const test = root.querySelector('.timing-test')
  const marker = dots.querySelector('b')
  const samples = dots.querySelectorAll('i')
  function read() {
    if (select.value === 'segments') return { type: 'segments', points: curve.points() }
    if (select.value === 'custom') return curve.points()
    if (select.value === 'jump') return { type: 'jump', height: height.valueAsNumber }
    if (select.value === 'step') return { type: 'step', at: fraction(at) }
    return select.value
  }
  const lift = (value, t) =>
    value.type === 'jump' ? -Math.min(48, (24 * value.height) / defaultHeight) * jumpLift(t) : 0
  let preview
  test.querySelector('button').onclick = () => {
    const value = read()
    if (!validNodeEase(value)) return
    preview?.cancel()
    // Preserve vertical edges exactly, even between two preview samples.
    const frame = (offset, y = progress(value, offset)) => ({
      offset,
      left: 100 * y + '%',
      transform: `translateY(${lift(value, offset)}px)`,
    })
    const p = value.type === 'step' ? [value.at, 0, value.at, 1] : value.points
    const frames = p ? [frame(0)] : Array.from({ length: 61 }, (_, i) => frame(i / 60))
    if (p) {
      for (let i = 0; i < p.length; i += 2) frames.push(frame(p[i], p[i + 1]))
      frames.push(frame(1))
    }
    preview = marker.animate(frames, { duration: 1000, fill: 'forwards' })
  }
  function draw() {
    const value = read()
    preview?.cancel()
    curve.draw(value)
    test.hidden = value === 'hold' || !validNodeEase(value)
    if (test.hidden) return
    dots.classList.toggle('jump', value.type === 'jump')
    test.querySelector('span').textContent =
      value.type === 'jump'
        ? `시간 50%에 ${value.height}px 위로`
        : value.type === 'step'
          ? `시간 ${percent(value.at)}%에 순간 이동`
          : `시간 50%에 ${percent(progress(value, 0.5))}% 진행`
    for (const [i, dot] of samples.entries()) {
      const t = i / (samples.length - 1)
      dot.style.left = percent(progress(value, t)) + '%'
      dot.style.transform = `translateY(${lift(value, t)}px)`
    }
  }
  function refresh() {
    curve.refresh()
    if (jump) jump.hidden = height.disabled = select.value !== 'jump'
    if (step) step.hidden = at.disabled = select.value !== 'step'
    draw()
  }
  function load(value) {
    select.value = Array.isArray(value) ? 'custom' : (value.type ?? value)
    curve.set(Array.isArray(value) ? value : value.type === 'segments' ? value.points : [])
    if (height) height.value = value.height ?? defaultHeight
    if (at) at.value = percent(value.at ?? 0.5)
    refresh()
  }
  if (at) at.oninput = draw
  if (height) height.oninput = draw
  select.addEventListener('input', refresh)
  panel.oninput = draw

  return { read, load }
}
