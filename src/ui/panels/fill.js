import { resolveFillReference, exclusionReason } from '../../scene/index.js'
import { escape as esc } from '../../shared/escape.js'
import { icon } from '../icons.js'

const scopes = {
  all: '전체 표시 레이어',
  current: '현재 레이어',
  ink: '선화 레이어',
  custom: '지정 레이어',
}

function layerChoices(layers, ids, { checkbox, reopen, $ }) {
  return [...layers]
    .reverse()
    .map((layer, index) => {
      const reason = exclusionReason(layer)
      const checked = ids.has(layer.id)
      const toggle = checkbox(
        checked,
        (on) => {
          const scroll = $('.ref-list').scrollTop
          if (on) ids.add(layer.id)
          else ids.delete(layer.id)
          reopen()
          const list = $('.ref-list')
          list.scrollTop = scroll
          list.querySelectorAll('input')[index].focus({ preventScroll: true })
        },
        !!reason && !checked,
      )
      return `<label class="ref-layer ${reason ? 'excluded' : ''}">
      ${toggle}<span>${esc(layer.name)}</span>
      ${reason ? '<small>' + reason + '</small>' : layer.locked ? icon('Lock', 14) : ''}
    </label>`
    })
    .join('')
}

export function fillSettings({ state, activeLayer, commit }, controls) {
  const { sel, reopen, range, cmd, note, rule } = controls
  const { layers } = state.doc
  const destination = activeLayer()
  const reference = state.fillReference
  const { sources, warning } = resolveFillReference(layers, destination, reference)
  const { mode, ids } = reference
  const selector = sel('참조 범위', scopes, mode, (next) => {
    reference.mode = next
    reopen()
  })
  let body = `<label class="ref-scope"><h3>참조 범위</h3>${selector}</label>`
  if (mode === 'custom') {
    body += `<div class="ref-list" role="group" aria-label="참조 레이어">
      ${layerChoices(layers, ids, controls)}
    </div>`
  }
  const description = {
    all: '보이는 경계 안에서 누른 부분만 칠해요. 전체 색을 바꾸려면 선택 도구를 사용하세요.',
    current: '현재 레이어에 보이는 경계 안에서만 칠해요.',
    ink: `‘${esc(sources[0]?.name)}’의 선과 도형 경계를 따라 새 면을 만들어요.`,
    custom: `선택한 레이어 ${sources.length}개의 선과 도형 경계를 따라 새 면을 만들어요.`,
  }
  body += `<div class="ref-destination">${icon('Layers', 16)}채색 대상<span>${esc(destination.name)}</span></div>`
  const blocked = destination.locked || !destination.visible
  body +=
    warning || blocked
      ? `<p class="ref-warning" role="status">${warning || '새 면을 저장하려면 대상 레이어의 잠금이나 숨김을 해제하세요.'}</p>`
      : note(description[mode])
  return (
    body +
    rule +
    range('틈새 허용치', state.gap, (v) => (state.gap = v), 0, 32, ' px') +
    cmd(
      '현재 색을 배경에 적용',
      () => {
        state.doc.bg = state.color
        commit()
      },
      'soft',
    )
  )
}
