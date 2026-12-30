import { clamp, dist, point } from './coordinates.js'
import { layerEditable } from '../scene/hierarchy.js'

const labels = {
  settings: '설정',
  extend: '이어 그리기',
  split: '분할',
  redraw: '다시 그리기',
  copy: '복제',
  remove: '삭제',
  done: '닫기',
  back: '뒤로',
  apply: '적용',
  align: '끝점 맞춤',
  clean: '선 정리',
  reduce: '간략화',
}

function buttons(s) {
  const task = s.sketchTask
  let html = ''
  const add = (key, label = labels[key], disabled = false, style = '') => {
    html +=
      '<button data-sketch-command="' +
      key +
      '" class="' +
      style +
      '" ' +
      (disabled ? 'disabled' : '') +
      '>' +
      label +
      '</button>'
  }
  const title = (text) => (html += '<span>' + text + '</span>')
  if (!task) {
    add('settings', '간략화')
    if (!s.dividerEdit.contour.closed) add('extend')
    add('redraw')
    add('split')
    add('copy')
    add('remove', labels.remove, false, 'danger')
    return html
  }
  if (task.mode === 'gaps') {
    title('틈 ' + task.bridges.length + '곳')
    add('settings')
    add('apply', '모두 연결', !task.bridges.length, 'primary')
  } else if (task.mode === 'sweep') {
    if (task.kind) {
      title(
        task.kind === 'reduce'
          ? task.count
          : task.changes.size + '개 ' + (task.kind === 'clean' ? '삭제' : '수정'),
      )
      add('back')
      add('apply', '적용', !task.changes.size, 'primary')
    } else {
      title(task.indices.size ? task.indices.size + '개' : '선을 쓸어 선택')
      if (task.indices.size) for (const k of ['reduce', 'align', 'clean']) add(k)
    }
    add('settings')
  } else {
    title(
      {
        extend: '초록색 끝점에서 드래그',
        redraw: '같은 선 위에서 시작과 끝',
        split: '나눌 위치 누르기',
      }[task.mode],
    )
    if (task.mode === 'extend') add('settings')
  }
  add('done', task.mode === 'sweep' ? '끝내기' : '취소')
  return html
}

export function sketchBar(s, { action, coords, hold, traceAt, eraseHit, overlay, busy }) {
  const bar = document.querySelector('#sketch-actions')
  const button = document.querySelector('#sketch-hold')
  const stage = bar.parentElement
  const rail = document.querySelector('#rail')
  const inspector = document.querySelector('#inspector')
  let prior, press
  bar.onclick = (e) => {
    const b = e.target.closest('[data-sketch-command]')
    if (b && !busy()) action(b.dataset.sketchCommand)
  }
  button.oncontextmenu = (e) => e.preventDefault()
  button.onpointerdown = (e) => {
    if (e.button || busy() || press || s.quickErase) return
    e.preventDefault()
    e.stopPropagation()
    button.setPointerCapture(e.pointerId)
    press = { id: e.pointerId, start: point(e) }
    hold(true)
  }
  function aim(e) {
    if (press?.id !== e.pointerId) return
    e.stopPropagation()
    if (!s.quickErase || busy()) return
    if (dist(press.start, point(e)) > 8) press.moved = true
    if (!press.moved) return
    const overArt = document.elementFromPoint(e.clientX, e.clientY)?.id === 'art'
    s.traceHit = overArt ? traceAt(coords(e), e.pointerType === 'touch' ? 15 : 9) : null
    overlay()
  }
  button.onpointermove = aim
  button.onpointerup = (e) => {
    if (press?.id !== e.pointerId) return
    aim(e)
    if (press.moved && !busy() && s.quickErase && s.traceHit) eraseHit(s.traceHit)
    press = null
    hold(false)
  }
  button.onlostpointercapture = button.onpointercancel = (e) => {
    if (press?.id !== e.pointerId) return
    press = null
    hold(false)
  }
  button.onkeydown = (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      if (!busy() && !e.repeat) hold(true)
    }
  }
  button.onkeyup = (e) => {
    if (e.key === ' ' || e.key === 'Enter') hold(false)
  }
  return () => {
    const active =
      s.sketching &&
      !s.curve &&
      s.showDividers &&
      !s.eraseDivider &&
      !s.picking &&
      !s.hand &&
      layerEditable(s.currentLayer)
    const showHold = active && !s.sketchTask
    if (button.hidden === showHold) button.hidden = !showHold
    const pressed = String(!!s.quickErase)
    if (showHold && button.getAttribute('aria-pressed') !== pressed)
      button.setAttribute('aria-pressed', pressed)
    const showBar = active && !s.quickErase && !s.dividerDraft && !!(s.dividerEdit || s.sketchTask)
    if (bar.hidden === showBar) bar.hidden = !showBar
    if (bar.hidden) return
    const html = buttons(s)
    if (html !== prior) bar.innerHTML = prior = html
    const { view } = s
    const left = rail.offsetWidth + 6,
      right = stage.clientWidth - inspector.offsetWidth - 6
    const width = bar.offsetWidth,
      height = bar.offsetHeight
    const anchor = s.dividerEdit?.anchor
    let x = (left + right) / 2,
      y = inspector.offsetWidth ? 10 : 60
    if (!s.sketchTask && anchor) {
      x = view.x + anchor.x * view.s
      const at = view.y + anchor.y * view.s
      y = at - height - 42
      if (y < 55) y = at + 42
    }
    bar.style.left = clamp(x - width / 2, left, right - width) + 'px'
    bar.style.top = clamp(y, 6, stage.clientHeight - height - (inspector.offsetWidth ? 50 : 130)) + 'px'
  }
}
