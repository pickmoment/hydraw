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
  let body = ''
  if (drawing) {
    function switchPen(sketch, mode = s.dividerMode, erase = false) {
      if (s.curve) input.curve.finish()
      input.sketch.clear()
      s.sketchPen = sketch
      s.dividerMode = mode
      s.eraseDivider = erase
      input.overlay()
    }
    body += segment({ ink: '일반 선', sketch: '밑그림 선' }, s.sketchPen ? 'sketch' : 'ink', (k) =>
      switchPen(k === 'sketch'),
    )
    if (s.sketchPen) {
      body += segment(modes, s.eraseDivider ? '' : s.dividerMode, (k) => switchPen(true, k))
      body += cmd(
        '밑그림 선 지우기',
        () => {
          switchPen(true, s.dividerMode, !s.eraseDivider)
          reopen()
        },
        s.eraseDivider ? 'active' : 'soft',
        '',
        !s.showDividers,
        s.eraseDivider,
      )
      if (!s.showDividers)
        body += note(
          '밑그림 선이 숨겨져 있어요. 눈 버튼 또는 3을 눌러 표시하면 수정하거나 지울 수 있어요.',
        )
      if (s.eraseDivider)
        return body + note('점선을 누르거나 가로지르면 한 획씩 지워져요. 이미 칠한 색은 유지됩니다.')
      body += note(
        '채색할 면을 나누려면 양쪽 윤곽을 이으세요. 파란 점선은 완성 그림에 나오지 않아요. 선택 도구로 점선을 누르면 이동하거나 노드를 편집할 수 있어요.',
      )
      if (s.dividerMode === 'bezier') return body + note(bezierHelp)
      if (s.dividerMode === 'line') body += note('Shift를 누르면 15° 간격으로 맞춥니다.')
      return body + note('기존 점선을 누르면 조절점을 옮길 수 있어요.')
    }
  }
  if (drawing && !compact) {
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
  if (!settings.penMode || settings.penMode === 'free') details += slider('손떨림 보정', 'smoothing')
  details += segment({ solid: '실선', dash: '파선', dot: '점선' }, style.dash, (k) => {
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
    styleSlider('질감', 'grain') +
    styleSlider('거칠기', 'roughness')
  body += advanced('pen-properties', details)
  if (drawing) body += brushPresets(context, controls)
  if (drawing && s.pen.penMode === 'line') body += note('Shift를 누르고 그리면 15° 간격으로 맞춥니다.')
  return body
}
