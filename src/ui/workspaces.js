import { icon } from './icons.js'
import mark from './mark.svg?inline'

const modes = [
  ['drawing', '그림', 'PenTool'],
  ['comic', '만화', 'PanelsTopLeft'],
  ['animation', '애니메이션', 'Film'],
]

export function workspaceNav(current) {
  const attribute = current === 'comic' ? 'data-cmd' : 'data-action'
  return `<div class="logo"><img alt="" src="${mark}">Hydraw</div>
  <nav class="workspaces" aria-label="작업 선택">
    ${modes
      .map(
        ([id, name, symbol]) =>
          `<button ${attribute}="${id}" ${current === id ? 'aria-current="true"' : ''}>${icon(symbol, 16)}${name}</button>`,
      )
      .join('')}
  </nav>`
}
