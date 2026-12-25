import { $, btn } from '../dom.js'
import { icon } from '../icons.js'
import { createControls } from './controls.js'
import { bindTextPanel } from './text.js'
import { toolPanel, dividerSelectionControls } from './tools.js'
import { selectedItems } from '../../scene/selection.js'
import { geometryFields, bindGeometry } from './geometry.js'
import { pickerHex } from '../../scene/gradient.js'
import { fingerSettings, fingerPreferences } from './finger.js'
import { fillCursorModes, fillCursorPositions } from './fill.js'

const storageKey = 'hydraw-studio-view'
const desktop = matchMedia('(min-width: 900px) and (min-height: 600px)')
const systemDark = matchMedia('(prefers-color-scheme: dark)')

export function createStudio(context, panels) {
  const { state: s, input, tools, panel, close, commit, summary } = context
  const root = document.documentElement
  const inspector = $('#inspector')
  const body = $('#inspector-body')
  const properties = $('#properties')
  const split = $('#splitter')
  const toolReturn = $('#tool-return')
  toolReturn.onclick = () => {
    close()
    $('#dock .tool.active').focus({ preventScroll: true })
  }
  const min = 280
  const max = () => Math.max(min, Math.min(420, Math.floor(innerWidth * 0.35)))
  const clamp = (v) => Math.max(min, Math.min(max(), Math.round(v)))
  let width = 300
  let lastTool
  let settingsScroll = 0
  let scrollHost
  let drag
  s.theme = 'system'
  s.dots = false
  s.smartGuides = true
  s.selectAllLayers = false
  s.fillCursor = 'detail'
  s.fillCursorPlacement = 'smart'
  s.fillCursorOpacity = 100
  s.fillCursorFont = 100
  let savedFinger
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey)) || {}
    savedFinger = saved.finger
    if (['light', 'dark', 'system'].includes(saved.theme)) s.theme = saved.theme
    if (Number.isFinite(saved.width)) width = Math.min(420, Math.max(min, saved.width))
    s.dots = saved.dots === true
    s.smartGuides = saved.smartGuides !== false
    s.selectAllLayers = saved.selectAllLayers === true
    s.showDividers = saved.showDividers !== false
    if (['sketch', 'art', 'both'].includes(saved.fillBoundary)) s.fillBoundary = saved.fillBoundary
    if (Object.hasOwn(fillCursorModes, saved.fillCursor)) s.fillCursor = saved.fillCursor
    if (Object.hasOwn(fillCursorPositions, saved.fillCursorPlacement))
      s.fillCursorPlacement = saved.fillCursorPlacement
    if (Number.isFinite(saved.fillCursorOpacity))
      s.fillCursorOpacity = Math.max(40, Math.min(100, saved.fillCursorOpacity))
    if (Number.isFinite(saved.fillCursorFont))
      s.fillCursorFont = Math.max(80, Math.min(130, saved.fillCursorFont))
    if (saved.traceScope === 'current') s.traceScope = 'current'
  } catch {}
  s.finger = fingerPreferences(savedFinger)
  const sketchButton = $('#zoom [data-action=toggleSketch]')
  function sketchStatus() {
    sketchButton.setAttribute('aria-pressed', String(s.showDividers))
    sketchButton.title = s.showDividers ? '밑그림 선 숨기기 (3)' : '밑그림 선 표시 (3)'
    sketchButton.innerHTML = icon(s.showDividers ? 'Eye' : 'EyeOff', 17)
  }
  sketchStatus()
  function toggleSketch() {
    s.showDividers = !s.showDividers
    if (!s.showDividers) {
      input.sketch.clear()
      s.traceMode = false
      s.eraseDivider = false
      if (s.picking === 'dividers') s.picking = false
      if (s.dividerSelection.length) {
        s.selected = null
        s.mode = 'move'
      }
    }
    sketchStatus()
    save()
    input.overlay()
    if (s.sketching || s.tool === 'pen' || s.tool === 'transform' || s.tool === 'fill') panels()
  }
  function save() {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          width,
          theme: s.theme,
          dots: s.dots,
          smartGuides: s.smartGuides,
          selectAllLayers: s.selectAllLayers,
          showDividers: s.showDividers,
          fillBoundary: s.fillBoundary,
          fillCursor: s.fillCursor,
          fillCursorPlacement: s.fillCursorPlacement,
          fillCursorOpacity: s.fillCursorOpacity,
          fillCursorFont: s.fillCursorFont,
          traceScope: s.traceScope,
          finger: s.finger,
        }),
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
    $('#dock').setAttribute('aria-orientation', desktop.matches ? 'vertical' : 'horizontal')
    const slot = $(desktop.matches ? '#footer-side' : '#workspace-controls')
    if ($('#side').parentElement !== slot) slot.append($('#side'))
  }
  layout()
  window.addEventListener('resize', () => {
    layout()
    input.reflow()
    if (s.panel === 'layers')
      panel.querySelector('.layerRow.current')?.scrollIntoView({ block: 'nearest' })
  })
  desktop.addEventListener('change', () => {
    if (s.panel !== 'tool') {
      render()
      return
    }
    const previous = desktop.matches ? panel : properties
    const expanded = [...previous.querySelectorAll('details[open]')].map((item) => item.className)
    panels()
    const current = desktop.matches ? properties : panel
    for (const item of current.querySelectorAll('details')) {
      item.open = expanded.includes(item.className)
    }
  })

  function selectionOverview({ cmd, row, checkbox }) {
    if (s.dividerSelection.length) return ''
    const { width: w, height: h, bg } = s.doc
    const items = selectedItems(s)
    const guides = `<label class="line option">스마트 안내선${checkbox(s.smartGuides, (v) => preference('smartGuides', v))}</label>`
    if (!items.length)
      return `<div class="document-info">
      <button data-action="resize:canvas" title="그림 크기 변경">${icon('Scaling', 17)}그림 크기<span>${w} × ${h} px</span></button>
      <label>배경색<input type="color" aria-label="캔버스 배경색" value="${pickerHex(bg)}"></label>
      </div>${guides}`
    const groupActions =
      items.length > 1
        ? btn('duplicate', 'Copy', '선택 복제', 'soft', 15) +
          btn('delete', 'Trash2', '선택 삭제', 'soft danger', 15)
        : ''
    return (
      `<div class="line"><h3>${items.length}개 선택</h3><small>px</small></div>` +
      geometryFields(items, s.mode === 'move') +
      row(
        cmd(icon('ScanSearch', 15) + '확대', input.fitSelection, 'soft grow', '선택 확대') +
          groupActions,
      ) +
      guides
    )
  }

  function drawProperties(inline) {
    const controls = createControls(properties, render)
    const transform = s.tool === 'transform'
    const overview = transform ? selectionOverview(controls) : ''
    const settings = toolPanel(context, controls)
    const finger = fingerSettings(context, controls)
    const headingButton = inline
      ? controls.cmd(icon('X', 17), close, 'panel-close', '닫기')
      : btn('panel:tool', 'Settings2', '세부 설정으로 이동', 'detail-button', 17)
    properties.innerHTML =
      `<div class="line properties-heading"><h2${inline ? ' id="panel-title"' : ''}>${tools[s.tool]}</h2>
      ${finger.toggle}<div class="row"><kbd>${s.keys[s.tool]}</kbd>${headingButton}</div></div>` +
      finger.body +
      overview +
      settings +
      (transform ? dividerSelectionControls(s) : '')
    if (!inline && !properties.querySelector('.advanced-settings'))
      properties.querySelector('.detail-button').remove()
    controls.bind()
    if (transform) bindGeometry(properties, context)
    bindTextPanel(context, controls)
    const background = properties.querySelector('.document-info input[type=color]')
    if (background)
      background.onchange = () => {
        s.doc.bg = background.value
        commit()
      }
  }
  function render() {
    summary()
    const detail = ['color', 'layers', 'board', 'sym'].includes(s.panel)
    const sidebar = desktop.matches && !document.body.classList.contains('focus-mode')
    const inline = sidebar && s.panel === 'tool'
    const visible = sidebar && !detail
    toolReturn.hidden = !sidebar || s.panel !== 'layers'
    if (!toolReturn.hidden)
      toolReturn.innerHTML = icon('ChevronRight', 15) + '도구 속성<small>' + tools[s.tool] + '</small>'
    if (lastTool !== s.tool) {
      settingsScroll = 0
      properties.replaceChildren()
    } else if (scrollHost) {
      settingsScroll = scrollHost.scrollTop
    }
    lastTool = s.tool
    body.classList.toggle('detail', detail || inline)
    panel.classList.toggle('inline-tool-settings', inline)
    if (inline) {
      if (properties.parentElement !== panel) {
        panel.replaceChildren(properties)
        panel.classList.remove('popover', 'text-ready', 'settings-collapsed')
        panel.onclick = panel.oninput = panel.onchange = panel.onkeydown = null
        delete panel.dataset.settings
      }
      panel.dataset.pos = 'tool'
      panel.hidden = false
    } else if (properties.parentElement !== body) {
      body.prepend(properties)
      properties.querySelector('#panel-title')?.removeAttribute('id')
    }
    properties.hidden = !visible
    scrollHost = visible ? (inline ? panel : body) : null
    if (visible) {
      drawProperties(inline)
      scrollHost.scrollTop = settingsScroll
    } else if (!sidebar && s.panel !== 'layers') {
      properties.replaceChildren()
    }
    return inline
  }
  function focusMode() {
    document.body.classList.toggle('focus-mode')
    close()
    if (!input.text.active) $('#art').focus({ preventScroll: true })
    input.reflow()
  }
  return { render, focusMode, preference, toggleSketch }
}
