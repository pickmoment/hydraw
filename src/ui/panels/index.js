import { icon } from '../icons.js'
import { createControls } from './controls.js'
import { filePanel, exportPanel, soundPanel } from './file.js'
import { toolPanel, symmetryPanel, dividerSelectionControls } from './tools.js'
import { layersPanel, bindLayerSheet } from './layers.js'
import { boardPanel } from './board.js'
import { colorPanel, bindColorInputs } from './color.js'
import { bindTextPanel } from './text.js'
import { fingerSettings } from './finger.js'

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
  tool: { title: '도구 설정', render: toolPanel, mount: bindTextPanel },
  sym: { title: '대칭', render: symmetryPanel, position: 'right' },
  layers: { title: '레이어', render: layersPanel, mount: bindLayerSheet, position: 'layers' },
  board: { title: '그림판', render: boardPanel, position: 'right' },
  color: { title: '색상', render: colorPanel, mount: bindColorInputs, position: 'left' },
}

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
  const { state, panel, tools, open, close } = context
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
  const heading = isText ? '텍스트' : key === 'tool' ? tools[state.tool] : title
  const finger = key === 'tool' ? fingerSettings(context, controls) : { toggle: '', body: '' }
  const closeButton = controls.cmd(icon('X', 18), close, 'panel-close', '닫기')
  const settingsJump =
    key === 'file'
      ? controls.cmd(
          icon('Settings2', 15) + '화면 설정',
          () => {
            const theme = panel.querySelector('.segment .active')
            theme.scrollIntoView({ block: 'center' })
            theme.focus({ preventScroll: true })
          },
          'settings-jump',
        )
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
  panel.classList.toggle('popover', ['file', 'export', 'sound'].includes(key))
  panel.innerHTML = `<div class="heading"><h2 id="panel-title">${heading}</h2>${finger.toggle}<div class="row panel-heading-actions">${toggle}${settingsJump}${closeButton}</div></div><div class="stack" id="panel-body">${finger.body}${body}</div>`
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
