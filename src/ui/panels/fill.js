import { fillModes, fillScopes, fillBoundaries } from '../tool-labels.js'
import { resolveFillReference, exclusionReason } from '../../scene/index.js'
import { escape as esc } from '../../shared/escape.js'
import { icon } from '../icons.js'
import { pickerHex } from '../../scene/gradient.js'
import { faceLookChoices, mediumChoices, paintSample } from './board.js'
import { gapRadius } from '../../geometry/gaps.js'

export const fillCursorModes = {
  detail: '자세히',
  compact: '간단히',
  minimal: '도구 모양만',
  auto: '자동',
}

export const fillCursorPositions = { smart: '자동', above: '위쪽', below: '아래쪽' }

const materialCharacter = {
  watercolor: '물감 고임',
  wetwash: '번짐과 여백',
  hatch: '빗금 굵기',
  crosshatch: '빗금 굵기',
  pencil: '빗금 밀도',
  crayon: '왁스 틈',
  oil: '붓자국 굴곡',
  pastel: '가루감',
  marker: '겹친 획',
  ink: '먹물 고임',
  charcoal: '가루감',
  airbrush: '분사 밀도',
  gouache: '불투명도 대비',
}

function layerChoices(layers, ids, { checkbox, reopen, $ }, updateCursor) {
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
          updateCursor()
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
  const { segment, range, note, colorWell, reopen, cmd, $, preview, drawPreviews, advanced } = controls
  const style = s.fillStyle
  const refresh = () => input.fill.updateStyle(true)
  const slider = (title, key, min = 0, max = 100, unit = '%', factor = 100) =>
    range(
      title,
      style[key] * factor,
      (v) => {
        style[key] = v / factor
        const guidance = $(`[data-fill-zero="${key}"]`)
        if (guidance) guidance.hidden = v !== 0
        drawPreviews()
        input.fill.updateStyle()
        input.updateDrawingCursor()
      },
      min,
      max,
      unit,
      refresh,
    )
  const zero = (key, message) =>
    `<p class="small" data-fill-zero="${key}"${style[key] !== 0 ? ' hidden' : ''}>${message}</p>`
  let body = segment(
    { replace: '덮어칠하기', over: '덧칠하기' },
    style.overpaint ? 'over' : 'replace',
    (k) => {
      if (style.overpaint === (k === 'over')) return
      if (!s.editingFill) input.fill.clear()
      style.overpaint = k === 'over'
      if (s.editingFill) refresh()
      input.overlay()
    },
  )
  if (style.overpaint)
    body +=
      slider('덧칠 농도', 'coatOpacity', 1) +
      note(
        s.fillFace
          ? '선택한 면의 마지막 한 겹에만 농도가 적용돼요.'
          : '같은 면에 다시 칠하면 색이 쌓여요. 농도는 다음 덧칠부터 적용돼요.',
      )
  body +=
    '<h3>채색 방식</h3>' +
    segment(fillModes, style.type, (k) => {
      if (k === style.type) return
      if (k === 'solid' || style.type === 'solid') {
        input.fill.changeMode(k)
        return
      }
      style.type = k
      refresh()
      input.overlay()
    })
  if (style.type !== 'solid') {
    body +=
      `<div class="fill-stops">` +
      colorWell('시작 색', pickerHex(s.color), color) +
      '<div class="fill-checker" role="img" aria-label="그라데이션 미리보기">' +
      preview((c) => paintSample(c, s, { d: 'M0 0H80V24H0Z' }), 160, 48) +
      '</div>' +
      colorWell('끝 색', style.end, (v) => {
        style.end = v
        refresh()
        reopen()
      }) +
      '</div>' +
      slider('시작 불투명도', 'startAlpha') +
      slider('끝 불투명도', 'endAlpha') +
      (s.fillFace
        ? ''
        : note(
            (style.type === 'linear'
              ? '드래그해 방향과 길이를 정하세요.'
              : '중심에서 바깥으로 드래그하세요.') + ' 칠한 면을 누르면 조절점이 나타나요.',
          ))
  }
  body += mediumChoices(s, controls, refresh)
  const hatch = style.medium === 'hatch' || style.medium === 'crosshatch'
  if (hatch) body += note('재료 강도를 높이면 빗금 사이로 바탕이 더 많이 비쳐요.')
  if (style.medium === 'wetwash')
    body += note('물감이 경계를 따라 불규칙하게 번지고 마른 자리에는 종이색이 남아요.')
  if (style.medium !== 'plain')
    body +=
      slider('재료 강도', 'strength') +
      zero('strength', '재료 강도가 0%이면 재료의 결이 표시되지 않아요.') +
      advanced(
        'fill-grain',
        slider(hatch ? '빗금 간격' : '재료 결 크기', 'grainScale', 25, 400) +
          slider(hatch ? '빗금 회전' : '재료 결 방향', 'grainAngle', 0, 360, '°', 1) +
          slider(materialCharacter[style.medium] ?? '재료 표현', 'character'),
        '재료 결 설정',
      )
  body += advanced(
    'fill-look',
    faceLookChoices(s, controls, refresh) +
      (style.look && style.look !== 'plain'
        ? slider('면 화풍 강도', 'lookStrength') +
          zero('lookStrength', '면 화풍 강도가 0%이면 화풍 효과가 표시되지 않아요.')
        : ''),
    '면 화풍 선택',
  )
  const edges =
    edgeSettings(
      controls,
      style.fade,
      style.edgeAlpha,
      (key, v) => {
        style[key] = v
        input.fill.updateStyle()
        input.updateDrawingCursor()
      },
      refresh,
    ) +
    range(
      '경계 확장',
      style.offset,
      (v) => {
        style.offset = v
        input.fill.updateStyle()
        input.updateDrawingCursor()
      },
      -32,
      32,
      ' px',
      refresh,
    ) +
    note('확장이 음수면 안쪽으로, 양수면 바깥쪽으로 경계를 옮겨요.')
  body += controls.advanced('fill-edges', edges, '경계 선명도와 확장')
  return body
}

function fillOptions({ state, input, preference }, { advanced, checkbox, sel, range }) {
  const style = state.fillStyle
  const option = (label, key) =>
    `<label class="line option">${label}${checkbox(style[key], (on) => {
      style[key] = on
      if (key === 'preview' || key === 'protectLines') input.fill.hover(null)
      if (key === 'protectLines') state.fillCheck?.refresh?.()
      input.overlay()
    })}</label>`
  const cursorPreference = (key, value) => {
    preference(key, value)
    input.updateDrawingCursor()
  }
  return advanced(
    'fill-options',
    option('선화 보호', 'protectLines') +
      option('드래그로 연속 채우기', 'continuous') +
      option('채울 영역 미리보기', 'preview') +
      `<label class="ref-scope"><h3>채우기 커서 표시</h3>${sel(
        '채우기 커서 표시',
        fillCursorModes,
        state.fillCursor,
        (mode) => cursorPreference('fillCursor', mode),
      )}</label>` +
      `<label class="ref-scope"><h3>커서 설명 위치</h3>${sel(
        '커서 설명 위치',
        fillCursorPositions,
        state.fillCursorPlacement,
        (mode) => cursorPreference('fillCursorPlacement', mode),
      )}</label>` +
      range(
        '커서 불투명도',
        state.fillCursorOpacity,
        (value) => cursorPreference('fillCursorOpacity', value),
        40,
        100,
      ) +
      range(
        '커서 글자 크기',
        state.fillCursorFont,
        (value) => cursorPreference('fillCursorFont', value),
        80,
        130,
      ),
    '채우기 옵션',
  )
}

export function fillSettings(context, controls) {
  const { state, activeLayer, commit, preference, input } = context
  const { sel, segment, reopen, range, cmd, note, rule } = controls
  let body = ''
  const { layers } = state.doc
  const destination = activeLayer()
  const reference = state.fillReference
  const sketchOnly = state.fillBoundary === 'sketch'
  const { references, warning, dividers } = resolveFillReference(
    state.doc,
    destination,
    reference,
    state.fillBoundary,
  )
  const { mode, ids } = reference
  body +=
    '<h3>채색 경계</h3>' +
    segment(fillBoundaries, state.fillBoundary, (next) => {
      if (next === state.fillBoundary) return
      input.fill.clear()
      preference('fillBoundary', next)
      input.overlay()
    })
  const selector = sel('참조 범위', fillScopes, mode, (next) => {
    input.fill.clear()
    reference.mode = next
    input.overlay()
    reopen()
  })
  body += `<label class="ref-scope"><h3>참조 범위</h3>${selector}</label>`
  if (mode === 'custom') {
    body += `<div class="ref-list" role="group" aria-label="참조 레이어">
      ${layerChoices(layers, ids, controls, () => {
        if (state.fillCheck) input.fill.clear()
        input.overlay()
      })}
    </div>`
  }
  body += `<div class="ref-destination">${icon('Layers', 16)}채색 대상<span>${esc(destination.name)}</span></div>`
  const scope = {
    all: '표시된 레이어',
    current: '현재 레이어',
    custom: `선택한 레이어 ${references.length}개`,
  }[mode]
  const description = {
    sketch: '밑그림과 캔버스 테두리를 경계로 사용해요.',
    art: '선과 면만 경계로 사용해요. 밑그림은 무시해요.',
    both: '선과 면, 밑그림을 경계로 사용해요.',
  }
  const blocked = destination.locked || !destination.visible || destination.opacity <= 0
  body +=
    warning || blocked
      ? `<p class="ref-warning" role="status">${warning || '채색 대상의 표시 상태, 불투명도와 잠금을 확인하세요.'}</p>`
      : note(scope + '의 ' + description[state.fillBoundary])
  if (!state.showDividers && dividers?.length && !blocked && !warning)
    body +=
      '<button class="soft" data-action="toggleSketch">숨긴 밑그림도 경계에 포함돼요 · 선 표시</button>'
  body += cmd(
    icon('ScanSearch', 17) + (state.fillCheck ? '영역 확인 끝내기' : '영역 확인'),
    () => {
      context.close()
      if (state.fillCheck) state.fillCheck.close()
      else input.fill.checkArea()
    },
    state.fillCheck ? 'active' : 'soft',
    '',
    !!warning,
  )
  if (sketchOnly) {
    if (!warning)
      body += note(
        `캔버스를 눌러 칠해질 면과 ${gapRadius}px 이내의 틈을 찾아보세요. 연결하면 현재 레이어에 밑그림 선이 추가돼요.`,
      )
  } else if (!warning)
    body += note(
      '열린 곳을 누르면 더 큰 틈새 허용치로 닫히는지 확인해요.' +
        (dividers?.length ? ' 밑그림 틈을 연결하려면 경계를 밑그림으로 바꾸세요.' : ''),
    )
  if (!sketchOnly)
    body += range(
      '틈새 허용치',
      state.gap,
      (v) => {
        state.gap = v
        state.fillCheck?.refresh?.()
        input.updateDrawingCursor()
      },
      0,
      32,
      ' px',
    )
  return (
    body +
    cmd('선화 아래 채색 레이어 추가', () => input.fill.addLayer(), 'soft') +
    '<div class="fill-face-actions">' +
    [
      ['edit', '칠한 면 편집'],
      ['copy', '면 스타일 복사'],
    ]
      .map(([mode, label]) =>
        cmd(
          label,
          () => {
            if (state.panel === 'tool') context.close()
            input.fill.pickStyle(mode)
          },
          'soft',
          '',
          false,
          state.fillPick === mode,
        ),
      )
      .join('') +
    '</div>' +
    (state.fillPick === 'edit'
      ? note('편집할 면을 누르세요.')
      : state.fillPick === 'copy'
        ? note('스타일을 가져올 면을 누르세요.')
        : '') +
    (state.fillFace
      ? cmd(
          state.fillStyle.type === 'solid' ? '채색 편집 완료' : '그라데이션 편집 완료',
          () => {
            input.fill.clear()
            input.overlay()
            reopen()
          },
          'soft',
        )
      : '') +
    rule +
    faceSettings(context, controls) +
    fillOptions(context, controls) +
    cmd(
      '현재 색을 배경에 적용',
      () => {
        state.doc.bg = state.color
        commit()
        controls.drawPreviews()
      },
      'soft',
    )
  )
}
