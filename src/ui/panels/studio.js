import { $, btn } from '../dom.js'
import { icon } from '../icons.js'
import { createControls } from './controls.js'
import { penSettings } from './pen.js'
import { toolPanel } from './tools.js'
import { drawLayerPreviews } from './layers.js'
import { escape as esc } from '../../shared/escape.js'
import { frame, selectedItems } from '../../scene/selection.js'
import { pickerHex } from '../../scene/gradient.js'

const storageKey = 'hydraw-studio-view'
const desktop = matchMedia('(min-width: 900px) and (min-height: 600px)')
const systemDark = matchMedia('(prefers-color-scheme: dark)')

export function createStudio(context, panels) {
  const { state: s, input, tools, activeLayer, close, commit, summary } = context
  const root = document.documentElement
  const inspector = $('#inspector')
  const body = $('#inspector-body')
  const properties = $('#properties')
  const layers = $('#quick-layers')
  const split = $('#splitter')
  const min = 280
  const max = () => Math.max(min, Math.min(420, Math.floor(innerWidth * 0.35)))
  const clamp = (v) => Math.max(min, Math.min(max(), Math.round(v)))
  let width = 300
  let dirty = true
  let lastTool
  let lastLayer
  let previewFrame
  let drag
  s.theme = 'system'
  s.dots = false
  s.smartGuides = true
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey)) || {}
    if (['light', 'dark', 'system'].includes(saved.theme)) s.theme = saved.theme
    if (Number.isFinite(saved.width)) width = Math.min(420, Math.max(min, saved.width))
    s.dots = saved.dots === true
    s.smartGuides = saved.smartGuides !== false
  } catch {}
  function save() {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ width, theme: s.theme, dots: s.dots, smartGuides: s.smartGuides }),
      )
    } catch {}
  }
  function theme() {
    const dark = s.theme === 'dark' || (s.theme === 'system' && systemDark.matches)
    root.dataset.theme = dark ? 'dark' : 'light'
    root.classList.toggle('dots', s.dots)
    document.querySelector('meta[name=theme-color]').content = dark ? '#242732' : '#ffffff'
  }
  function preference(key, value) {
    s[key] = value
    theme()
    save()
  }
  systemDark.addEventListener('change', theme)
  theme()

  function setWidth() {
    root.style.setProperty('--inspector-width', clamp(width) + 'px')
    split.setAttribute('aria-valuemin', min)
    split.setAttribute('aria-valuemax', max())
    split.setAttribute('aria-valuenow', clamp(width))
  }
  function resize(next) {
    width = clamp(next)
    setWidth()
    input.reflow()
  }
  split.title = '드래그로 너비 조절 · 두 번 눌러 초기화'
  split.onpointerdown = (e) => {
    if (e.button !== 0) return
    drag = { id: e.pointerId, start: e.clientX, width: inspector.offsetWidth }
    split.setPointerCapture(e.pointerId)
  }
  split.onpointermove = (e) => {
    if (drag?.id === e.pointerId) resize(drag.width + drag.start - e.clientX)
  }
  split.onlostpointercapture = () => {
    drag = null
    save()
  }
  split.ondblclick = () => {
    resize(300)
    save()
  }
  split.onkeydown = (e) => {
    const target = {
      ArrowLeft: clamp(width) + 12,
      ArrowRight: clamp(width) - 12,
      Home: min,
      End: max(),
    }[e.key]
    if (!target) return
    e.preventDefault()
    e.stopPropagation()
    resize(target)
    save()
  }
  function layout() {
    setWidth()
    const slot = $(desktop.matches ? '#footer-side' : '#workspace-controls')
    if ($('#side').parentElement !== slot) slot.append($('#side'))
  }
  layout()
  window.addEventListener('resize', () => {
    layout()
    input.reflow()
  })
  desktop.addEventListener('change', panels)

  function selection(controls) {
    const { cmd, row, checkbox } = controls
    const { width: w, height: h, bg } = s.doc
    const items = selectedItems(s)
    const guides = `<label class="line option">스마트 안내선${checkbox(s.smartGuides, (v) => preference('smartGuides', v))}</label>`
    if (!items.length)
      return `<div class="document-info">
      <button data-action="resize:canvas" title="캔버스 크기 변경">${icon('Scaling', 17)}캔버스<span>${w} × ${h} px</span></button>
      <label>배경색<input type="color" aria-label="캔버스 배경색" value="${pickerHex(bg)}"></label>
      </div>${guides}
      <button class="soft" data-action="selectAll">${icon('Scan', 16)}전체 선택</button>`
    const [a, , b] = frame(items)
    const dimensions = [
      ['X', a.x],
      ['Y', a.y],
      ['W', b.x - a.x],
      ['H', b.y - a.y],
    ]
    return (
      `<div class="line"><h3>${items.length}개 선택</h3><small>px</small></div>
      <div class="geometry">${dimensions.map(([field, n]) => `<span><small>${field}</small>${Math.round(n * 10) / 10}</span>`).join('')}</div>` +
      row(
        btn('duplicate', 'Copy', '선택 복제', 'soft grow', 16) +
          btn('delete', 'Trash2', '선택 삭제', 'soft danger grow', 16) +
          cmd(icon('ScanSearch', 16), input.fitSelection, 'soft grow', '선택 확대'),
      ) +
      guides
    )
  }

  function drawProperties() {
    const controls = createControls(properties, render)
    const settings =
      s.tool === 'transform'
        ? selection(controls)
        : s.tool === 'pen'
          ? penSettings({ ...context, compact: true }, controls)
          : s.tool === 'text'
            ? `<button class="soft" data-action="panel:tool">글꼴 및 문단 설정</button>`
            : toolPanel(context, controls)
    properties.innerHTML =
      `<div class="line"><h2>${tools[s.tool]}</h2><div class="row">
      <kbd>${s.keys[s.tool]}</kbd>${btn('panel:tool', 'Settings2', '상세 설정', 'detail-button', 17)}</div></div>` +
      settings
    controls.bind()
    const background = properties.querySelector('.document-info input[type=color]')
    if (background)
      background.onchange = () => {
        s.doc.bg = background.value
        commit()
      }
  }
  function drawLayers() {
    const current = activeLayer()
    if (!dirty && lastLayer === current && layers.childElementCount) return
    lastLayer = current
    dirty = false
    const list = [...s.doc.layers].reverse()
    const offset = Math.max(0, list.indexOf(current) - 5)
    layers.innerHTML =
      `<div class="line"><button data-action="layerList">레이어 ${icon('ChevronRight', 14)}</button><small>${list.length}</small></div>` +
      list
        .slice(offset, offset + 6)
        .map(
          (layer, index) =>
            `<button data-action="pinLayer:${index + offset}" class="mini-layer ${layer === current ? 'active' : ''}" aria-pressed="${layer === current}"><canvas></canvas><span>${esc(layer.name)}</span>${!layer.visible ? icon('EyeOff', 15) : layer.locked ? icon('Lock', 14) : layer === current ? '<i></i>' : ''}</button>`,
        )
        .join('') +
      (list.length > 6 ? '<button data-action="layerList" class="soft">모든 레이어 보기</button>' : '')
    drawLayerPreviews({ panel: layers, state: s, offset })
  }
  function invalidate() {
    dirty = true
    if (previewFrame) return
    previewFrame = requestAnimationFrame(() => {
      previewFrame = null
      if (!layers.hidden) drawLayers()
    })
  }
  function render() {
    summary()
    const detail = ['tool', 'color', 'layers', 'style', 'sym'].includes(s.panel)
    const quick = desktop.matches && !detail && !document.body.classList.contains('focus-mode')
    for (const button of $('#inspector-tabs').children) {
      const active = (button.dataset.action === 'layerList') === (s.panel === 'layers')
      button.classList.toggle('active', active)
      button.setAttribute('aria-pressed', active)
    }
    body.classList.toggle('detail', detail)
    if (lastTool !== s.tool || detail) body.scrollTop = 0
    lastTool = s.tool
    layers.hidden = properties.hidden = !quick
    if (!quick) {
      properties.replaceChildren()
      layers.replaceChildren()
      return
    }
    drawProperties()
    drawLayers()
  }
  function focusMode() {
    document.body.classList.toggle('focus-mode')
    close()
    if (!input.text.active) $('#art').focus({ preventScroll: true })
    input.reflow()
  }
  return { render, invalidate, focusMode, preference }
}
