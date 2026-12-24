import { resolveFillReference, exclusionReason } from '../../scene/index.js'
import { escape as esc } from '../../shared/escape.js'
import { icon } from '../icons.js'
import { pickerHex } from '../../scene/gradient.js'
import { fillTiles } from '../../scene/pencil.js'

function textureSample(style, color) {
  if (style.pattern === 'none') return ''
  const marks = fillTiles[style.pattern]
    .map(({ d, color, alpha }) => `<path d="${d}" fill="${color}" opacity="${alpha}"/>`)
    .join('')
  return `<svg class="fill-sample" width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" fill="${pickerHex(color)}"/>
    <g opacity="${style.strength}">${marks}</g></svg>`
}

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

function faceSettings(
  { state: s, input, color },
  { segment, range, sel, note, colorWell, reopen, cmd, $ },
) {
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
  const slider = (title, key) =>
    range(
      title,
      style[key] * 100,
      (v) => {
        style[key] = v / 100
        const bar = $('[data-fill-preview]')
        if (bar) bar.style.background = preview()
        $('.fill-sample g')?.setAttribute('opacity', style.strength)
        input.fill.updateStyle()
      },
      0,
      100,
      '%',
      refresh,
    )
  let body =
    '<h3>채색 방식</h3>' +
    segment({ solid: '단색', linear: '선형', radial: '방사형' }, style.type, (k) => {
      if (k === 'solid') input.fill.clear()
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
  body +=
    '<label class="line fill-pattern"><h3>질감</h3>' +
    sel('질감', { none: '없음', paper: '종이결', dots: '점묘', hatch: '빗금' }, style.pattern, (v) => {
      style.pattern = v
      refresh()
      reopen()
    }) +
    textureSample(style, s.color) +
    '</label>'
  if (style.pattern !== 'none') body += slider('질감 강도', 'strength')
  return body
}

export function fillSettings(context, controls) {
  const { state, activeLayer, commit, input } = context
  const { sel, reopen, range, cmd, note, rule } = controls
  const finish = () => {
    if (state.curve) input.curve.finish()
    input.fill.clear()
  }
  let body =
    '<div class="fill-modes">' +
    controls.segment(
      { paint: '채우기', divide: '면 나누기', erase: '경계선 지우기' },
      state.fillMode,
      (k) => {
        finish()
        state.fillMode = k
        input.overlay()
      },
    ) +
    '</div>'
  if (state.fillMode === 'divide') {
    return (
      body +
      controls.segment({ free: '자유곡선', line: '직선', bezier: '베지어' }, state.dividerMode, (k) => {
        finish()
        state.dividerMode = k
        input.overlay()
      }) +
      note(
        state.dividerMode === 'bezier'
          ? '점을 찍거나 드래그해 굽힙니다. 첫 점을 누르면 닫히고 Enter로 완료합니다.'
          : '경계선을 양쪽 윤곽에 닿게 그리세요. 그린 선을 누르면 점을 옮길 수 있어요.',
      ) +
      note('채색 경계선은 채우기 도구에서만 보이며 완성 이미지에는 포함되지 않아요.')
    )
  }
  if (state.fillMode === 'erase')
    return (
      body + note('점선을 누르거나 가로질러 드래그하면 경계선이 한 획씩 지워져요. 칠한 색은 유지됩니다.')
    )
  body +=
    faceSettings(context, controls) +
    `<label class="line option">채색 경계선 표시${controls.checkbox(state.showDividers, (on) => {
      state.showDividers = on
      input.overlay()
    })}</label>` +
    rule
  const { layers } = state.doc
  const destination = activeLayer()
  const reference = state.fillReference
  const { sources, warning } = resolveFillReference(layers, destination, reference)
  const { mode, ids } = reference
  const selector = sel('참조 범위', scopes, mode, (next) => {
    reference.mode = next
    reopen()
  })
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
