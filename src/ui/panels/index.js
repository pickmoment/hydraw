import { toolTitle } from '../tool-labels.js'
import { icon } from '../icons.js'
import { createControls } from './controls.js'
import { filePanel, exportPanel, soundPanel } from './file.js'
import { toolPanel, symmetryPanel, dividerSelectionControls } from './tools.js'
import { layersPanel, bindLayerSheet } from './layers.js'
import { boardPanel } from './board.js'
import { colorPanel, bindColorInputs } from './color.js'
import { bindTextPanel } from './text.js'
import { bindGeometry } from './geometry.js'
import { studioTitle } from '../../watercolor/panel.js'

const panels = {
  file: {
    title: '그림 메뉴',
    render: filePanel,
    mount({ panel, installButton }) {
      if (installButton) panel.querySelector('.menu-group').append(installButton)
    },
  },
  export: { title: '내보내기', render: exportPanel },
  sound: { title: '소리', render: soundPanel },
  tool: {
    title: '도구 설정',
    render: toolPanel,
    mount(context, controls) {
      if (context.state.tool === 'transform') bindGeometry(context.panel, context)
      bindTextPanel(context, controls)
    },
  },
  sym: { title: '대칭', render: symmetryPanel, position: 'right' },
  layers: { title: '레이어', render: layersPanel, mount: bindLayerSheet, position: 'layers' },
  board: { title: '그림판', render: boardPanel, position: 'right' },
  color: { title: '색상', render: colorPanel, mount: bindColorInputs, position: 'left' },
}

export const isPopover = (key) => ['file', 'export', 'sound'].includes(key)

export function positionToolPanel(panel) {
  if (panel.hidden || !['tool', 'text'].includes(panel.dataset.pos)) return
  const stage = panel.closest('#stage')
  const tool = stage.querySelector('#dock .tool.active')
  if (!tool) return
  const workspace = stage.getBoundingClientRect()
  const button = tool.getBoundingClientRect()
  panel.style.setProperty('--tool-anchor-center', `${button.left + button.width / 2 - workspace.left}px`)
}

export function showPanels(context) {
  const { state, panel, open, close } = context
  const key = state.panel
  panel.style.translate = ''
  if (key !== 'layers' || panel.hidden || panel.dataset.pos !== 'layers') {
    delete panel.dataset.sheet
    delete panel.dataset.currentLayer
  }
  const { title, render, mount, position } = panels[key]
  const controls = createControls(panel, () => open(key))
  const compactPen = key === 'tool' && state.tool === 'pen'
  const body =
    render(compactPen ? { ...context, compactPen } : context, controls) +
    (key === 'tool' && state.tool === 'transform' ? dividerSelectionControls(state) : '')
  const isText =
    key === 'tool' && (state.tool === 'text' || (state.tool === 'transform' && context.selected()?.text))
  const wash = key === 'tool' && state.tool === 'wash'
  const heading = wash
    ? studioTitle(state.wash)
    : isText
      ? '텍스트'
      : key === 'tool'
        ? toolTitle(state.tool)
        : title
  const closeButton = controls.cmd(icon('X', 18), close, 'panel-close', '닫기')
  const jump = (selector, symbol, label, target = 'button') =>
    controls.cmd(
      icon(symbol, 15) + label,
      () => {
        if (key === 'tool') collapse(false)
        const section = panel.querySelector(selector)
        section.scrollIntoView({ block: 'start' })
        section.querySelector(target).focus({ preventScroll: true })
      },
      'settings-jump',
    )
  const settingsJump =
    key === 'file'
      ? jump('.menu-insert', 'Plus', '삽입') +
        jump('.menu-settings', 'Settings2', '화면 설정', '.segment .active')
      : key === 'tool' && state.tool === 'sketch'
        ? jump('.sketch-insert', 'Plus', '삽입')
        : wash
          ? jump('.wash-mixer', 'Palette', '혼색판', 'canvas')
          : ''
  const settingsKey = key === 'tool' ? `${state.tool}:${isText}` : ''
  const collapsed =
    !panel.hidden &&
    panel.dataset.settings === settingsKey &&
    panel.classList.contains('settings-collapsed')
  const toggle =
    key === 'layers'
      ? '<button type="button" class="sheet-toggle" aria-controls="panel-body"></button>'
      : key === 'color'
        ? `<button class="mobile-palettes" data-action="palettes" aria-label="팔레트 관리" aria-haspopup="dialog">${icon('Palette', 17)}팔레트 관리</button>`
        : key === 'tool'
          ? `<button class="settings-toggle" type="button" aria-controls="panel-body">${icon('ChevronDown', 17)}</button>`
          : ''
  panel.hidden = false
  panel.dataset.settings = settingsKey
  panel.dataset.pos = isText ? 'text' : (position ?? key)
  panel.classList.toggle('compact-pen', compactPen)
  panel.classList.toggle('text-ready', isText && state.tool === 'text' && !context.input.text.active)
  panel.classList.toggle('popover', isPopover(key))
  panel.innerHTML = `<div class="heading"><h2 id="panel-title">${heading}</h2><div class="row panel-heading-actions">${toggle}${settingsJump}${closeButton}</div></div><div class="stack" id="panel-body">${body}</div>`
  function collapse(value) {
    panel.classList.toggle('settings-collapsed', value)
    const button = panel.querySelector('.settings-toggle')
    if (!button) return
    const label = value ? '도구 설정 펼치기' : '도구 설정 접기'
    button.setAttribute('aria-expanded', String(!value))
    button.setAttribute('aria-label', label)
    button.title = label
    button.onclick = () => collapse(!value)
  }
  collapse(collapsed)
  controls.bind()
  mount?.(context, controls)
  if (key === 'tool') positionToolPanel(panel)
}
