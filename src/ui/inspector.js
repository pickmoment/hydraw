import { $, btn } from './dom.js'
import { icon, toolArt } from './icons.js'
import { escape as esc } from '../shared/escape.js'
import { penLine, penOutline } from '../geometry/pen.js'
import { createControls } from './panels/controls.js'
import { strokeSettings, toolPanel } from './panels/tools.js'
import { layer } from '../scene/model.js'
import { drawLayerPreviews } from './panels/layers.js'
import { pickerHex } from './panels/color.js'
import { bindTextPanel } from './panels/text.js'

export const desktop = matchMedia('(min-width: 900px) and (min-height: 600px)')

function swash(s) {
  if (!$('#swash')) return
  const points = Array.from({ length: 77 }, (_, i) => {
    const t = i / 76
    return {
      x: 17 + t * 196,
      y: 26 + 12 * Math.cos(2.7 * Math.PI * t + 0.42),
      p: 0.04 + 0.66 * Math.sin(t * Math.PI) ** 1.5,
    }
  })
  const size = s.pen.size <= 12 ? s.pen.size : 12 + 3 * Math.log2(s.pen.size / 12)
  const d = penOutline({ ...s.pen, size, points, spine: penLine(points, s.pen.smoothing) })
  $('#swash').innerHTML = `<path d="${d}" opacity="${s.pen.opacity}" fill="${esc(s.color)}"/>`
}

// An HSV plane and hue slider share the active color with the palette.
// Keep the last hue when dragging over white or black.
let hue = 218,
  saturation = 0,
  value = 0
function fromHex(hex) {
  const [r, g, b] = hex.match(/[0-9a-f]{2}/gi).map((v) => parseInt(v, 16) / 255)
  value = Math.max(r, g, b)
  const d = value - Math.min(r, g, b)
  if (value) saturation = d / value
  if (d)
    hue =
      ((value === r ? (g - b) / d : value === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360
}
function toHex() {
  return (
    '#' +
    [5, 3, 1]
      .map((n) => {
        const k = (n + hue / 60) % 6
        return Math.round(255 * value * (1 - saturation * Math.max(0, Math.min(1, k, 4 - k))))
          .toString(16)
          .padStart(2, '0')
      })
      .join('')
  )
}
export function syncPicker(s) {
  swash(s)
  if (!$('#tone')) return
  const hex = pickerHex(s.color)
  if (toHex() !== hex.toLowerCase()) fromHex(hex)
  const p = $('#picker')
  p.style.setProperty('--hue', hue)
  p.style.setProperty('--color', s.color)
  p.style.setProperty('--x', saturation * 100 + '%')
  p.style.setProperty('--y', (1 - value) * 100 + '%')
  $('#hue').value = hue
  $('#quickHex').value = hex.toUpperCase()
  $('#tone').setAttribute('aria-label', '채도와 밝기 ' + s.color + ' · 방향키로 조절')
}

export function createInspector(context) {
  const { state: s, activeLayer, tools, input, commit, open, close, color, paint, panels } = context
  const quick = $('#quick'),
    list = $('#layerList'),
    picker = $('#picker')
  picker.innerHTML = `<div class="section-head"><h2>색상</h2>${btn('pick', 'Pipette', '스포이트 (I)', '', 17)}</div>
  <div id="tone" tabindex="0" role="button"><i></i></div>
  <input type="range" id="hue" min="0" max="360" step="1" aria-label="색조">
  <div class="color-code"><button data-action="panel:color" title="색상 설정" aria-label="색상 설정"></button><input id="quickHex" aria-label="색상 코드" maxlength="7" spellcheck="false"><button data-action="panel:color" title="팔레트 관리" aria-label="팔레트 관리">${icon('Ellipsis', 18)}</button></div>`
  const tone = $('#tone'),
    hex = $('#quickHex')
  let dragging = false
  function preview() {
    s.color = toHex()
    context.colors()
    if (input.text.active) input.text.refresh()
  }
  function move(e) {
    const box = tone.getBoundingClientRect()
    saturation = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width))
    value = 1 - Math.min(1, Math.max(0, (e.clientY - box.top) / box.height))
    preview()
  }
  tone.onpointerdown = (e) => {
    tone.setPointerCapture(e.pointerId)
    dragging = true
    move(e)
  }
  tone.onpointermove = (e) => {
    if (dragging) move(e)
  }
  tone.onlostpointercapture = () => {
    dragging = false
    color(s.color)
  }
  tone.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      open('color')
      return
    }
    if (!e.key.startsWith('Arrow')) return
    e.preventDefault()
    e.stopPropagation()
    const step = e.shiftKey ? 0.1 : 0.01
    saturation = Math.max(
      0,
      Math.min(1, saturation + step * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft'))),
    )
    value = Math.max(0, Math.min(1, value + step * ((e.key === 'ArrowUp') - (e.key === 'ArrowDown'))))
    color(toHex())
  }
  $('#hue').oninput = (e) => {
    hue = +e.target.value
    preview()
  }
  $('#hue').onchange = () => color(s.color)
  hex.onkeydown = (e) => {
    if (e.key === 'Enter') hex.blur()
  }
  hex.onchange = () => {
    const v = hex.value.replace(/^#/, '')
    if (/^[a-f0-9]{6}$/i.test(v)) color('#' + v)
    else syncPicker(s)
  }
  let previewFrame
  function previewLayers() {
    if (previewFrame || !desktop.matches || !list.childElementCount) return
    previewFrame = requestAnimationFrame(() => {
      previewFrame = null
      if (!list.childElementCount) return
      if (list.querySelectorAll('canvas').length !== s.doc.layers.length) return layers()
      drawLayerPreviews({ panel: list, state: s })
    })
  }
  function layers() {
    const scroll = list.querySelector('.layer-stack')?.scrollTop ?? 0
    const current = activeLayer()
    const controls = createControls(list, layers)
    const { cmd, ico } = controls
    const change = (fn) => {
      fn()
      s.selected = null
      commit()
      if (s.panel) close()
      else {
        context.rails()
        panels()
      }
    }
    list.innerHTML =
      `<div class="section-head"><h2>레이어</h2><div class="grow"></div>` +
      (s.pin
        ? cmd(
            '자동',
            () => {
              s.pin = null
              s.selected = null
              input.overlay()
              context.rails()
              panels()
            },
            'unpin',
            '자동 레이어로 전환',
          )
        : '') +
      ico('Plus', '레이어 추가', () =>
        change(() => {
          const next = layer('레이어 ' + (s.doc.layers.length + 1))
          s.doc.layers.splice(s.doc.layers.indexOf(current) + 1, 0, next)
          s.pin = next.id
        }),
      ) +
      ico('Ellipsis', '레이어 관리', () => open('layers')) +
      '</div>' +
      '<div class="layer-stack">' +
      s.doc.layers
        .slice()
        .reverse()
        .map(
          (o) =>
            '<div class="mini-layer ' +
            (o === current ? 'current' : '') +
            '">' +
            cmd(
              '<canvas></canvas><span>' + esc(o.name) + '</span>',
              () => {
                s.pin = o === current && s.pin ? null : o.id
                s.selected = null
                input.overlay()
                context.rails()
                panels()
              },
              'grow',
            ) +
            (o.locked ? ico('Lock', '잠금 풀기', () => change(() => (o.locked = false))) : '') +
            ico(o.visible ? 'Eye' : 'EyeOff', o.visible ? '레이어 숨김' : '레이어 표시', () =>
              change(() => (o.visible = !o.visible)),
            ) +
            '</div>',
        )
        .join('') +
      '</div>'
    controls.bind()
    list.querySelector('.layer-stack').scrollTop = scroll
    previewLayers()
  }
  function properties() {
    const controls = createControls(quick, properties)
    const t = s.tool
    const brush = t === 'pen' || t === 'eraser'
    const title = t === 'transform' && context.selected()?.text ? 'text' : t
    const heading = `<div class="section-head">${toolArt(title, 18)}<h2>${tools[title]}</h2></div>`
    const preview = t === 'pen' ? '<svg id="swash" viewBox="0 0 230 52" aria-hidden="true"></svg>' : ''
    let details
    if (brush)
      details = strokeSettings(
        {
          ...context,
          paint: (fast) => {
            paint(fast)
            swash(s)
          },
        },
        { ...controls, note: () => '' },
        true,
      )
    else details = toolPanel(context, t === 'blob' ? { ...controls, note: () => '' } : controls)
    quick.innerHTML = heading + preview + '<div class="stack">' + details + '</div>'
    controls.bind()
    if (t === 'text') bindTextPanel(context, controls)
    swash(s)
  }
  function refresh() {
    const inspect = $('#inspector')
    const key = s.panel
    inspect.dataset.open = key
    if (!desktop.matches || document.body.classList.contains('collapsed')) {
      list.replaceChildren()
      quick.replaceChildren()
      return
    }
    if (key && !['file', 'export', 'sound'].includes(key)) quick.replaceChildren()
    else properties()
    if (key === 'layers') list.replaceChildren()
    else layers()
    syncPicker(s)
  }
  desktop.addEventListener('change', refresh)
  refresh.previewLayers = previewLayers
  return refresh
}
