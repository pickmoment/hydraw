import {
  getPenStyle,
  penDefaults,
  penPresets,
  penStyleFields,
  presetPen,
} from '../../geometry/pen-style.js'
import { refresh } from '../../scene/source.js'

export function penSettings(
  { state: s, input, commit, paint },
  { cmd, segment, range, sel, row, note, reopen, advanced },
  item,
) {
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
    paint(true)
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
    body += segment({ free: '자유곡선', line: '직선', bezier: '베지어' }, s.pen.penMode, (k) => {
      if (s.curve) input.curve.finish()
      s.pen.penMode = k
    })
    if (s.pen.penMode === 'bezier')
      body +=
        '<p class="small">점을 찍거나 드래그해 굽힙니다. 첫 점을 누르면 닫히고 Enter로 완료합니다.</p>'
  }
  body +=
    '<div class="pen-kinds">' +
    Object.entries(penPresets)
      .map(([tip, { label }]) =>
        cmd(
          label,
          () => {
            const { size, opacity, penStyle } = presetPen(tip)
            update({ tip, opacity, ...(drawing ? { size } : {}) }, penStyle)
            end()
            reopen()
          },
          tip === settings.tip ? 'active' : '',
        ),
      )
      .join('') +
    '</div>'
  body += slider(drawing ? '굵기' : '선 굵기', 'size', 1, 180, ' px', 1)
  let details = slider('불투명도', 'opacity', 1)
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
  if (drawing && s.pen.penMode === 'line') body += note('Shift를 누르고 그리면 15° 간격으로 맞춥니다.')
  return body
}
