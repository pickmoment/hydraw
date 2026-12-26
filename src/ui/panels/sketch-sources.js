import { icon } from '../icons.js'

const sources = [
  ['addSolid', 'Box', '입체 모형 추가'],
  ['addFigure', 'PersonStanding', '인체 모형 추가'],
  ['parts', 'PencilRuler', '내 부품'],
]

export const sketchSources = `<div class="sketch-sources" role="group" aria-label="모형과 부품">
  ${sources
    .map(
      ([action, symbol, label]) =>
        `<button class="soft" data-action="${action}">${icon(symbol, 19)}${label}</button>`,
    )
    .join('')}
</div>`
