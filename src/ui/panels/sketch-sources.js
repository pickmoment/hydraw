import { icon } from '../icons.js'
import { layerEditable } from '../../scene/hierarchy.js'

const sources = [
  ['addSolid', 'Box', '입체 모형 추가'],
  ['addFigure', 'PersonStanding', '인체 모형 추가'],
  ['parts', 'PencilRuler', '내 부품'],
]

export function sketchSources(layer) {
  const editable = layerEditable(layer)
  const buttons = sources.map(([action, symbol, label]) => {
    const disabled = !editable && action !== 'parts'
    return `<button class="soft" data-action="${action}" ${disabled ? 'disabled' : ''}>${icon(symbol, 19)}${label}</button>`
  })
  const hint = editable
    ? ''
    : '<p class="small">모형이나 부품을 넣으려면 현재 레이어를 표시하고 잠금을 해제하세요.</p>'
  return `<div class="sketch-sources" role="group" aria-label="모형과 부품">${buttons.join('')}</div>${hint}`
}
