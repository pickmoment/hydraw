import {
  getPenStyle,
  penDefaults,
  penPresets,
  penStyleFields,
  presetPen,
} from '../../geometry/pen-style.js'
import { penOutline } from '../../geometry/pen.js'
import { grainPattern } from '../../scene/pencil.js'
import { refresh } from '../../scene/source.js'
import { brushPresets } from './brush-presets.js'

// Draw the samples with the same nib, pressure response, opacity and
// grain used by the canvas. Cache the outlines across panel refreshes.
const spines = {
  round: 'M12 44 C43 7 62 11 83 32 S123 61 164 17',
  pencil: 'M9 42 Q64 2 92 16 C110 26 36 52 67 50 S131 25 166 23',
  taper: 'M6 56 C33 26 57 7 79 28 S118 68 171 17',
  flat: 'M16 45 C77 -43 44 96 99 32 C144 -22 111 83 161 24',
  marker: 'M24 38 Q74 16 101 31 T153 28',
  highlight: 'M10 41 L166 23',
}
const samples = new Map()
const modes = { free: '자유곡선', line: '직선', bezier: '베지어' }
const bezierHelp = '점을 찍거나 드래그해 굽힙니다. 첫 점을 누르면 닫히고 Enter로 완료합니다.'
function sample(tip, compact) {
  const key = tip + (compact ? '-compact' : '')
  if (samples.has(key)) return samples.get(key)
  const pen = presetPen(tip)
  const points = [0.15, 0.85, 0.56, 0.1].map((p, i) => ({ x: i * 50, y: 0, t: i * 40, p }))
  const d = penOutline({ ...pen, spine: spines[tip], points })
  const grain = pen.penStyle.grain
  const id = 'brush-grain-' + key
  const defs = grain ? `<defs>${grainPattern(id, 'currentColor', grain)}</defs>` : ''
  const fill = grain ? `url(#${id})` : 'currentColor'
  const svg = `<svg aria-hidden="true" viewBox="0 0 176 64">${defs}<path d="${d}" fill="${fill}" opacity="${pen.opacity}"/></svg>`
  samples.set(key, svg)
  return svg
}

export function dividerSnapOption({ state: s, input }, { checkbox }) {
  return (
    '<label class="line option">끝점 자동 맞춤' +
    checkbox(s.snapDividers, (enabled) => {
      s.snapDividers = enabled
      s.dividerSnapPoint = null
      input.overlay()
    }) +
    '</label>'
  )
}

export function sketchSettings(context, controls) {
  const { state: s, input } = context
  const { cmd, segment, note, reopen } = controls
  function change(mode, erase = false) {
    if (s.curve) input.curve.finish()
    input.sketch.clear()
    s.dividerMode = mode
    s.eraseDivider = erase
    input.overlay()
  }
  let body = '<button class="soft" data-action="gallery:insert">밑그림 선 템플릿 추가</button>'
  if (!s.showDividers) body += '<button class="soft" data-action="toggleSketch">밑그림 선 표시</button>'
  body +=
    '<div class="segment">' +
    cmd(
      '밑그림 선',
      () => {
        change(s.dividerMode)
        reopen()
      },
      s.eraseDivider ? '' : 'active',
      '',
      false,
      !s.eraseDivider,
    ) +
    cmd(
      '밑그림 선 지우기',
      () => {
        change(s.dividerMode, true)
        reopen()
      },
      s.eraseDivider ? 'active' : '',
      '',
      !s.showDividers,
      s.eraseDivider,
    ) +
    '</div>'
  if (s.eraseDivider)
    return body + note('점선을 누르거나 가로지르면 한 획씩 지워져요. 이미 칠한 색은 유지됩니다.')
  body += segment(modes, s.dividerMode, (k) => change(k))
  body += dividerSnapOption(context, controls)
  body += note(
    '파란 점선은 채색 영역을 나눠요. 실제 선으로 그리려면 스마트 펜에서 따라 그리기를 켜세요.',
  )
  if (s.dividerMode === 'bezier') return body + note(bezierHelp)
  if (s.dividerMode === 'line') body += note('Shift를 누르면 15° 간격으로 맞춥니다.')
  return body
}

function traceOption({ state: s, input, toggleSketch }, { checkbox, reopen, $, note }) {
  const available = !!s.doc.dividers?.length
  const toggle = checkbox(
    s.tracing,
    (enabled) => {
      if (s.curve) input.curve.finish()
      input.sketch.clear()
      s.traceMode = enabled
      if (enabled && !s.showDividers) toggleSketch()
      else {
        input.overlay()
        reopen()
      }
      $('.trace-option input')?.focus({ preventScroll: true })
    },
    !available,
  )
  const add = available ? '' : '<button data-action="gallery:insert">밑그림 추가</button>'
  return (
    `<div class="line trace-option"><label class="row option">${toggle}따라 그리기</label>${add}</div>` +
    (s.tracing
      ? note('파란 점선을 누르면 현재 펜과 색으로 선 전체를 그려요. 원래 밑그림은 그대로 남아요.')
      : '')
  )
}

export function penSettings(context, controls, item) {
  const { state: s, input, commit, paint, compact } = context
  const { cmd, segment, range, sel, row, note, reopen, advanced } = controls
  const drawing = !item
  const settings = item
    ? {
        ...item,
        size: item.size ?? penDefaults.size,
        opacity: item.opacity ?? penDefaults.opacity,
        smoothing: item.smoothing ?? penDefaults.smoothing,
      }
    : s.pen
  const style = getPenStyle(settings)
  function update(changes, styleChanges) {
    const pen = item ?? s.pen
    if (!pen.penStyle) {
      pen.penStyle = getPenStyle(pen)
      if (!Object.hasOwn(penPresets, pen.tip)) pen.tip = 'round'
      for (const key of penStyleFields) delete pen[key]
      delete pen.texture
    }
    if (styleChanges) pen.penStyle = { ...pen.penStyle, ...styleChanges }
    Object.assign(pen, changes)
    if (item) {
      item.penMode ??= 'free'
      item.size ??= penDefaults.size
      refresh(item)
    }
    paint()
    if (item || s.curve) input.overlay()
    else input.updateDrawingCursor()
  }
  const end = () => {
    if (item) commit()
  }
  function choose(key, value) {
    update(null, { [key]: value })
    end()
    reopen()
  }
  function slider(label, key, min = 0, max = 100, unit = '%', scale = 100) {
    return range(label, settings[key] * scale, (v) => update({ [key]: v / scale }), min, max, unit, end)
  }
  function styleSlider(label, key, min = 0, max = 100, unit = '%', scale = 100) {
    return range(
      label,
      style[key] * scale,
      (v) => update(null, { [key]: v / scale }),
      min,
      max,
      unit,
      end,
    )
  }
  let body = drawing ? traceOption(context, controls) : ''
  if (drawing && !s.tracing) {
    body += segment(modes, s.pen.penMode, (k) => {
      if (s.curve) input.curve.finish()
      s.pen.penMode = k
    })
    if (s.pen.penMode === 'bezier') body += note(bezierHelp)
  }
  body +=
    '<div class="pen-kinds" role="group" aria-label="펜 종류">' +
    Object.entries(penPresets)
      .map(([tip, { label }]) =>
        cmd(
          sample(tip, compact) + label,
          () => {
            const { size, opacity, penStyle } = presetPen(tip)
            update({ tip, opacity, ...(drawing ? { size } : {}) }, penStyle)
            end()
            reopen()
          },
          tip === settings.tip ? 'active' : '',
          label,
          false,
          tip === settings.tip,
        ),
      )
      .join('') +
    '</div>'
  body += slider(drawing ? '굵기' : '선 굵기', 'size', 1, 180, ' px', 1)
  body += slider('불투명도', 'opacity', 1)
  if (compact) return body
  let details = ''
  if (!s.tracing && (!settings.penMode || settings.penMode === 'free'))
    details += slider('손떨림 보정', 'smoothing')
  details +=
    '<h3>선 모양</h3>' +
    segment({ solid: '실선', dash: '파선', dot: '점선' }, style.dash, (k) => {
      update(null, { dash: k })
      end()
    })
  details += row(
    (style.dash === 'dot'
      ? ''
      : sel('선 끝', { round: '둥근 끝', butt: '평평한 끝', square: '사각 끝' }, style.cap, (v) =>
          choose('cap', v),
        )) +
      sel('연결 모양', { round: '둥근 연결', miter: '각진 연결', bevel: '깎은 연결' }, style.join, (v) =>
        choose('join', v),
      ),
  )
  details +=
    '<h3>펜촉과 필압</h3>' +
    range(
      '납작함',
      (1 - style.aspect) * 100,
      (v) => update(null, { aspect: (100 - v) / 100 }),
      0,
      95,
      '%',
      end,
    ) +
    styleSlider('펜촉 각도', 'nibAngle', 0, 180, '°', 1) +
    styleSlider('필압 감도', 'sensitivity') +
    styleSlider('최소 굵기', 'minimum', 1) +
    styleSlider('시작 가늘기', 'taperStart') +
    styleSlider('끝 가늘기', 'taperEnd') +
    '<h3>표면 질감</h3>' +
    styleSlider('질감', 'grain') +
    styleSlider('거칠기', 'roughness')
  body += advanced('pen-properties', details)
  if (drawing) body += brushPresets(context, controls)
  if (drawing && !s.tracing && s.pen.penMode === 'line')
    body += note('Shift를 누르고 그리면 15° 간격으로 맞춥니다.')
  return body
}
