import { icon } from '../icons.js'
import { createControls } from './controls.js'
import { filePanel, exportPanel, soundPanel } from './file.js'
import { toolPanel, symmetryPanel } from './tools.js'
import { layersPanel, drawLayerPreviews } from './layers.js'
import { stylePanel, drawStylePreviews } from './style.js'
import { colorPanel, bindColorInputs } from './color.js'
import { bindTextPanel } from './text.js'

const panels = {
  file: { title: '그림 메뉴', render: filePanel },
  export: { title: '내보내기', render: exportPanel },
  sound: { title: '소리', render: soundPanel },
  tool: { title: '도구 설정', render: toolPanel, mount: bindTextPanel },
  sym: { title: '대칭', render: symmetryPanel, position: 'right' },
  layers: { title: '레이어', render: layersPanel, mount: drawLayerPreviews, position: 'right' },
  style: { title: '스타일', render: stylePanel, mount: drawStylePreviews, position: 'right' },
  color: { title: '색상', render: colorPanel, mount: bindColorInputs, position: 'left' },
}

export function positionToolPanel(panel) {
  if (panel.hidden || !['tool', 'text'].includes(panel.dataset.pos)) return
  const stage = panel.closest('#stage')
  const tool = stage.querySelector('#dock .tool.active')
  if (!tool) return
  const workspace = stage.getBoundingClientRect()
  const button = tool.getBoundingClientRect()
  panel.style.setProperty('--tool-anchor-right', `${button.right - workspace.left}px`)
  panel.style.setProperty('--tool-anchor-center', `${button.left + button.width / 2 - workspace.left}px`)
  const css = getComputedStyle(panel)
  const topGap = parseFloat(css.getPropertyValue('--panel-top-gap'))
  const bottomGap = parseFloat(css.getPropertyValue('--panel-bottom-gap'))
  if (Number.isFinite(topGap) && Number.isFinite(bottomGap)) {
    const top = Math.min(button.top - workspace.top, stage.clientHeight - bottomGap - panel.offsetHeight)
    panel.style.setProperty('--tool-anchor-top', `${Math.max(topGap, top)}px`)
  }
}

export function showPanels(context) {
  const { state, panel, tools, open, close } = context
  const key = state.panel
  const { title, render, mount, position } = panels[key]
  const controls = createControls(panel, () => open(key))
  const body = render(context, controls)
  const isText =
    key === 'tool' && (state.tool === 'text' || (state.tool === 'transform' && context.selected()?.text))
  const heading = isText ? '텍스트' : key === 'tool' ? tools[state.tool] : title
  const closeButton = controls.cmd(icon('X', 18), close, '', '닫기')
  panel.hidden = false
  panel.dataset.pos = isText ? 'text' : (position ?? key)
  panel.classList.toggle('text-ready', isText && state.tool === 'text' && !context.input.text.active)
  panel.classList.toggle('popover', ['file', 'export', 'sound'].includes(key))
  panel.innerHTML = `<div class="heading"><h2>${heading}</h2>${closeButton}</div><div class="stack">${body}</div>`
  controls.bind()
  mount?.(context, controls)
  if (key === 'tool') positionToolPanel(panel)
}
