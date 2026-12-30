import {
  drawModes,
  sketchModeLabel,
  fillModes,
  tools,
  brushName,
  studioDetail,
} from '../ui/tool-labels.js'
import { toolArt } from '../ui/icons.js'
import { penPresets } from '../geometry/pen-style.js'
import { pickerHex } from '../scene/gradient.js'
import { media } from '../effects/materials.js'
import { hit } from '../scene/hit-test.js'
import { clamp } from './coordinates.js'
import { setBrushCursor } from './brush-cursor.js'

const percent = (value) => Math.round(value * 100) + '%'
const join = (...parts) => parts.filter(Boolean).join(' · ')

// Snapshot the settings once per contact. Moving the tip must not rebuild the
// fill reference or walk the drawing to find a new target on every sample.
function describe(s, fillSettings) {
  const { tool, currentLayer: layer, pen, fillStyle: style } = s
  const result = { name: tools[tool], target: layer.name }
  if (layer.locked) result.warning = '레이어 잠김'
  else if (!layer.visible) result.warning = '숨긴 레이어'
  else if (!layer.opacity) result.warning = '레이어 불투명도 0%'
  if (tool === 'pen' || tool === 'fill') result.color = pickerHex(s.color).toUpperCase()
  if (tool === 'pen') {
    result.name = penPresets[pen.tip].label
    result.mode = join(
      s.tracing ? '따라 그리기' : drawModes[pen.penMode],
      pen.size + ' px',
      percent(pen.opacity),
    )
    result.diameter = pen.size
  } else if (tool === 'sketch') {
    result.mode =
      s.eraseDivider || s.quickErase
        ? s.sectionEraser
          ? '구간 지우기'
          : '선 지우기'
        : join(sketchModeLabel(s), s.dividerMode !== 'ruler' && s.snapDividers && '자동 맞춤')
  } else if (tool === 'wash') {
    result.name = brushName(s.wash)
    result.diameter = s.wash.size
    result.color = s.wash.color
    result.mode = join(s.wash.size + ' px', studioDetail[s.wash.medium] + ' ' + percent(s.wash.water))
  } else if (tool === 'touch') {
    result.diameter = s.touchSize
    result.mode = join(s.touchSize + ' px', '강도 ' + percent(s.touchStrength))
  } else if (tool === 'eraser') {
    const partial = s.eraseMode === 'stroke'
    if (partial) result.diameter = s.eraser
    result.mode = partial ? '부분 지우기 · ' + s.eraser + ' px' : '도형 지우기'
  } else if (tool === 'fill') {
    const fill = fillSettings()
    result.warning = fill.warning
    result.mode = s.fillPick
      ? s.fillPick === 'copy'
        ? '설정 복사'
        : '면 편집'
      : join(fillModes[style.type], style.overpaint && fill.coat)
    result.strength = join(
      style.medium !== 'plain' && fill.medium,
      style.look !== 'plain' && fill.appearance,
    )
    result.detail = join('재료 ' + fill.medium, '화풍 ' + fill.appearance)
    result.target = join('대상 ' + layer.name, fill.edges, s.fillReference.mode !== 'all' && fill.source)
    if (style.type !== 'solid') result.end = pickerHex(style.end).toUpperCase()
  }
  result.radius = ((result.diameter ?? 0) * s.view.s) / 2
  return result
}

function workspace(stage, view) {
  const left = stage.querySelector('#rail').offsetWidth + 8
  const right = view.right - 8
  let top = stage.offsetTop + 8
  for (const bar of stage.querySelectorAll(
    '#zoom,#workspace-controls,#exit-focus,#curve-actions,#save-alert',
  )) {
    const box = bar.getBoundingClientRect()
    if (box.height && box.left < right && box.top < stage.offsetTop + 95)
      top = Math.max(top, box.bottom + 7)
  }
  const button = stage.querySelector('#finger-draw').getBoundingClientRect()
  const paper = stage.querySelector('#art').getBoundingClientRect()
  return { left, right, top, bottom: view.bottom - 4, button, paper }
}

// Prefer the side opposite the hand, including diagonal and sideways offsets.
// Near an edge, try all four sides before docking the label in the workspace.
function place(area, point, width, height, radius, fixed) {
  const { left, right, top, bottom, button, paper } = area
  const center = (left + right - width) / 2
  if (!point) {
    if (top + height > paper.top && paper.left - left > width + 4) return [left, top]
    return [center, top]
  }
  const { x, y, fingerX, fingerY } = point
  const clear = (u, v) =>
    u >= left &&
    u + width <= right &&
    v >= top &&
    v + height <= bottom &&
    (button.width === 0 ||
      u >= button.right ||
      u + width <= button.left ||
      v >= button.bottom ||
      v + height <= button.top) &&
    (fingerX < u - 38 || fingerX > u + width + 38 || fingerY < v - 44 || fingerY > v + height + 44) &&
    (x < u - 16 || x > u + width + 16 || y < v - 16 || y > v + height + 16)
  const dx = clamp(x - width / 2, left, right - width)
  const dy = clamp(y - height / 2, top, bottom - height)
  const gap = Math.max(26, radius + 12)
  const dock = [
    [center, top],
    [left, top],
    [right - width, top],
  ]
  const near = [
    [dx, Math.min(y - gap, fingerY - 46) - height],
    [dx, Math.max(y + gap, fingerY + 46)],
    [Math.min(x - gap, fingerX - 40) - width, dy],
    [Math.max(x + gap, fingerX + 40), dy],
  ]
  // On a portrait phone the full fill description can cover most of a
  // landscape drawing. Use the spare strip just outside the paper first.
  if (height > 54) near.unshift([dx, paper.top - height - 8], [dx, paper.bottom + 8])
  const candidates = fixed ? [...dock, ...near] : [...near, ...dock]
  return (
    candidates.find(([u, v]) => clear(u, v)) ?? [
      center,
      fingerY < (top + bottom) / 2 ? bottom - height : top,
    ]
  )
}

export function createTouchCursor({ state: s, stage, navigating, fillSettings }) {
  const hud = document.createElement('div')
  hud.id = 'touch-hud'
  hud.hidden = true
  hud.setAttribute('aria-hidden', 'true')
  hud.innerHTML =
    '<div><span></span><strong></strong><i></i><span></span></div><small></small><small></small><small></small><b></b>'
  const [heading, detail, target, previewInfo, warning] = hud.children
  const [icon, name, chip, mode] = heading.children
  const ring = document.createElement('div')
  ring.id = 'touch-range'
  ring.hidden = true
  stage.append(hud, ring)
  let info, area, point, timer, width, height, previous
  const supported = () => s.hasTouch && s.tool !== 'transform' && s.tool !== 'text'

  function refresh() {
    info = describe(s, fillSettings)
    area = workspace(stage, s.view)
    if (hud.dataset.tool !== s.tool) {
      hud.dataset.tool = s.tool
      icon.innerHTML = toolArt(s.tool, 15)
    }
    hud.style.maxWidth = Math.min(330, area.right - area.left) + 'px'
    name.textContent = info.name
    chip.hidden = !info.color
    if (info.color)
      chip.style.background = info.end
        ? `linear-gradient(to right,${info.color},${info.end})`
        : info.color
    previous = null
  }

  function update() {
    if (
      !supported() ||
      navigating() ||
      document.hidden ||
      (!point && !matchMedia('(pointer: coarse)').matches)
    ) {
      hud.hidden = ring.hidden = true
      return
    }
    if (!point) refresh()
    const preview = point && s.tool === 'fill' && s.fillStyle.preview && s.fillPreview
    const outside = point?.outside
    const snap = s.sketching && s.dividerSnapPoint
    const warn =
      (outside && '그림 밖입니다') ||
      info.warning ||
      preview?.warning ||
      point?.warning ||
      (point &&
        !point.drawing &&
        (s.tracing || (s.sketching && s.sectionEraser)) &&
        !s.traceHit &&
        '밑그림 선 없음')
    const compact = point?.drawing && !preview && !warn && !snap
    const phase = !point ? 'idle' : compact ? 'drawing' : point.aim ? 'aim' : 'contact'
    const description = join(info.mode, !point && info.strength, !point && info.color)
    const details =
      point && !compact && info.detail && join(info.color, info.end && '→ ' + info.end, info.detail)
    const previewText =
      preview &&
      !preview.warning &&
      join('영역 미리보기', preview.color && '기존 ' + preview.color, preview.under)
    const subject =
      point &&
      !compact &&
      join(
        snap && '선에 맞춤',
        s.traceHit && '밑그림 ' + (s.traceHit.index + 1),
        s.tool === 'pen' && info.color,
        point.target,
        info.target,
      )
    const key = join(phase, description, details, subject, previewText, warn)
    if (previous !== key) {
      previous = key
      hud.dataset.phase = phase
      mode.textContent = description
      detail.textContent = details || ''
      target.textContent = subject || ''
      previewInfo.textContent = previewText || ''
      warning.textContent = warn || ''
      hud.hidden = false
      width = hud.offsetWidth
      height = hud.offsetHeight
    }
    const [x, y] = place(
      area,
      point,
      width,
      height,
      info.radius,
      outside || s.finger.position === 'fixed',
    )
    hud.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  }

  function track(e, p, drag, finger) {
    if (!supported() || navigating()) return
    const aim = !!finger
    const screen = finger?.screen ?? e
    const pressed = finger?.started ?? true
    const x = screen.clientX,
      y = screen.clientY
    const outside = p.x < 0 || p.y < 0 || p.x >= s.doc.width || p.y >= s.doc.height
    if (!point || point.pressed !== pressed) {
      refresh()
      if (info.radius) setBrushCursor(ring, s, 2 * info.radius)
      point = { id: e.pointerId, aim, pressed, startX: x, startY: y }
    }
    const moving = Math.hypot(x - point.startX, y - point.startY) > 5
    Object.assign(point, {
      x,
      y,
      outside,
      fingerX: e.clientX,
      fingerY: e.clientY,
      drawing: pressed && drag && !drag.inspect && (aim || moving),
      target: '',
      warning: '',
    })
    const brush = s.tool === 'touch'
    const eraser = s.tool === 'eraser'
    ring.hidden = aim || !(brush || eraser || s.tool === 'wash') || !info.radius
    if (!ring.hidden) {
      ring.style.left = x + 'px'
      ring.style.top = y + 'px'
    }
    clearTimeout(timer)
    if (brush && pressed && !drag) point.warning = '채색 재료가 있는 면을 눌러 주세요.'
    if (finger && !finger.inside && !outside) point.warning = '화면 밖입니다'
    if (finger?.inside && !pressed && !info.warning && (brush || eraser || s.fillPick)) {
      timer = setTimeout(() => {
        const found = hit(s.doc, p, s.fillPick === 'copy' ? null : s.pin, true, eraser ? 4 : 0)
        if (!found) point.warning = eraser ? '표시점에 도형 없음' : '색 면 없음'
        else if (brush && (!found.paint.medium || !found.paint.strength))
          point.warning = '붓결을 바꿀 재료 없음'
        else
          point.target = join(
            pickerHex(found.paint.color).toUpperCase(),
            media[found.paint.medium]?.name,
          )
        update()
      }, 180)
    }
    update()
  }

  function clear() {
    clearTimeout(timer)
    point = null
    ring.hidden = true
    update()
  }

  return {
    track,
    clear,
    update,
    direct: (e) => !!point && point.id === e.pointerId && !point.aim,
    get active() {
      return !!point
    },
  }
}
