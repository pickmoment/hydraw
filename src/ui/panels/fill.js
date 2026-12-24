import { resolveFillReference, exclusionReason } from '../../scene/index.js'
import { escape as esc } from '../../shared/escape.js'
import { icon } from '../icons.js'
import { pickerHex } from '../../scene/gradient.js'
import { mediumChoices } from './board.js'
import { sketchReference } from '../sketches.js'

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

export function edgeSettings({ range, note }, fade, alpha, change, end, limit = 96) {
  return (
    '<h3>경계 선명도</h3>' +
    range(
      '경계 범위',
      fade,
      (v) => change('fade', v),
      0,
      Math.max(1, limit, Math.ceil(fade)),
      'px',
      end,
    ) +
    range('최종 불투명도', alpha * 100, (v) => change('edgeAlpha', v / 100), 0, 100, '%', end) +
    note('지정한 폭만큼 가장자리로 갈수록 색이 옅어져요. 범위가 0px이면 경계가 또렷해요.')
  )
}

function faceSettings({ state: s, input, color }, controls) {
  const { segment, range, note, colorWell, reopen, cmd, $ } = controls
  const style = s.fillStyle
  const refresh = () => input.fill.updateStyle(true)
  const preview = () => {
    const stop = (c, alpha) =>
      c +
      Math.round(alpha * 255)
        .toString(16)
        .padStart(2, '0')
    const stops = stop(pickerHex(s.color), style.startAlpha) + ',' + stop(style.end, style.endAlpha)
    return style.type === 'linear'
      ? `linear-gradient(to right,${stops})`
      : `radial-gradient(circle,${stops})`
  }
  const slider = (title, key, min = 0) =>
    range(
      title,
      style[key] * 100,
      (v) => {
        style[key] = v / 100
        if (key === 'strength') controls.drawPreviews()
        const bar = $('[data-fill-preview]')
        if (bar) bar.style.background = preview()
        input.fill.updateStyle()
      },
      min,
      100,
      '%',
      refresh,
    )
  let body = segment(
    { replace: '덮어칠하기', over: '덧칠하기' },
    style.overpaint ? 'over' : 'replace',
    (k) => {
      if (style.overpaint === (k === 'over')) return
      input.fill.clear()
      style.overpaint = k === 'over'
      input.overlay()
    },
  )
  if (style.overpaint)
    body +=
      slider('덧칠 농도', 'coatOpacity', 1) +
      note('같은 면에 다시 칠하면 색이 쌓여요. 농도는 마지막 한 겹에만 적용됩니다.')
  body +=
    '<h3>채색 방식</h3>' +
    segment({ solid: '단색', linear: '선형', radial: '방사형' }, style.type, (k) => {
      if (k === 'solid' || style.type === 'solid') input.fill.clear()
      style.type = k
      refresh()
      input.overlay()
    })
  if (style.type !== 'solid') {
    body +=
      `<div class="fill-stops">` +
      colorWell('시작 색', pickerHex(s.color), color) +
      `<div class="fill-checker"><div data-fill-preview style="background:${preview()}"></div></div>` +
      colorWell('끝 색', style.end, (v) => {
        style.end = v
        refresh()
        reopen()
      }) +
      '</div>' +
      slider('시작 불투명도', 'startAlpha') +
      slider('끝 불투명도', 'endAlpha') +
      (s.fillFace
        ? cmd(
            '그라데이션 편집 완료',
            () => {
              input.fill.clear()
              input.overlay()
              reopen()
            },
            'soft',
          )
        : note(
            (style.type === 'linear'
              ? '드래그해 방향과 길이를 정하세요.'
              : '중심에서 바깥으로 드래그하세요.') + ' 칠한 면을 누르면 조절점이 나타나요.',
          ))
  }
  body += mediumChoices(s, controls, refresh)
  if (style.medium !== 'plain') body += slider('화풍 강도', 'strength')
  const edges =
    edgeSettings(
      controls,
      style.fade,
      style.edgeAlpha,
      (key, v) => {
        style[key] = v
        input.fill.updateStyle()
      },
      refresh,
    ) +
    range(
      '경계 확장',
      style.offset,
      (v) => {
        style.offset = v
        input.fill.updateStyle()
      },
      -32,
      32,
      ' px',
      refresh,
    ) +
    note('확장이 음수면 안쪽으로, 양수면 바깥쪽으로 경계를 옮겨요.')
  body += controls.advanced('fill-edges', edges, '경계 선명도와 확장')
  if (style.type === 'solid' && s.fillFace)
    body += cmd(
      '채색 편집 완료',
      () => {
        input.fill.clear()
        reopen()
      },
      'soft',
    )
  return body
}

export function fillSettings(context, controls) {
  const { state, activeLayer, commit } = context
  const { sel, reopen, range, cmd, note, rule } = controls
  let body = sketchReference(state.doc.sketchId, controls) + faceSettings(context, controls) + rule
  const { layers } = state.doc
  const destination = activeLayer()
  const reference = state.fillReference
  const { sources, warning } = resolveFillReference(layers, destination, reference)
  const { mode, ids } = reference
  const selector = sel('참조 범위', scopes, mode, (next) => {
    reference.mode = next
    reopen()
  })
  body += `<div class="ref-destination">${icon('Layers', 16)}채색 대상<span>${esc(destination.name)}</span></div>`
  body += `<label class="ref-scope"><h3>참조 범위</h3>${selector}</label>`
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
  const blocked = destination.locked || !destination.visible
  body +=
    warning || blocked
      ? `<p class="ref-warning" role="status">${warning || '새 면을 저장하려면 대상 레이어의 잠금이나 숨김을 해제하세요.'}</p>`
      : note(description[mode])
  return (
    body +
    range('틈새 허용치', state.gap, (v) => (state.gap = v), 0, 32, ' px') +
    rule +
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
