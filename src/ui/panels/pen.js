import { penKinds, penDefaults, presets } from '../../geometry/pen.js'
import { refresh, isPen } from '../../scene/source.js'

export function penSettings(
  { state: s, selected, input, commit, paint },
  { cmd, checkbox, segment, range, sel, row, note, reopen },
  item,
) {
  const drawing = !item
  const last = selected()
  const previous = drawing && last && isPen(last) && !s.curve ? last : null
  const settings = item ? { ...penDefaults, ...item } : s.pen
  const target = item ?? (s.applyLast ? previous : null)
  function update(changes) {
    if (drawing) Object.assign(s.pen, changes)
    if (target) {
      target.penMode ??= 'free'
      Object.assign(target, changes)
      refresh(target)
    }
    paint(true)
    if (target || s.curve) input.overlay()
  }
  const end = () => {
    if (target) commit()
  }
  function choose(key, value) {
    update({ [key]: value })
    end()
    reopen()
  }
  function slider(label, key, min = 0, max = 100, unit = '%', scale = 100) {
    return range(label, settings[key] * scale, (v) => update({ [key]: v / scale }), min, max, unit, end)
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
    if (previous)
      body +=
        '<label class="row pen-last">' +
        checkbox(s.applyLast, (v) => {
          s.applyLast = v
          reopen()
        }) +
        '마지막 획에도 적용</label>'
  }
  body +=
    '<div class="pen-kinds">' +
    Object.entries(penKinds)
      .map(([tip, label]) =>
        cmd(
          label,
          () => {
            if (settings.tip === tip) return
            const [size, opacity] = presets[tip]
            update({ tip, opacity, ...(drawing && !target ? { size } : {}) })
            end()
            reopen()
          },
          tip === settings.tip ? 'active' : '',
        ),
      )
      .join('') +
    '</div>'
  body +=
    slider(drawing ? '굵기' : '선 굵기', 'size', 1, 180, ' px', 1) + slider('불투명도', 'opacity', 1)
  if (!settings.penMode || settings.penMode === 'free') body += slider('손떨림 보정', 'smoothing')
  if (settings.tip === 'round') {
    body += segment({ solid: '실선', dash: '파선', dot: '점선' }, settings.dash, (k) => {
      update({ dash: k })
      end()
    })
    body += row(
      (settings.dash === 'dot'
        ? ''
        : sel('선 끝', { round: '둥근 끝', butt: '평평한 끝', square: '사각 끝' }, settings.cap, (v) =>
            choose('cap', v),
          )) +
        sel(
          '연결 모양',
          { round: '둥근 연결', miter: '각진 연결', bevel: '깎은 연결' },
          settings.join,
          (v) => choose('join', v),
        ),
    )
  }
  if (settings.tip === 'pencil') body += slider('질감', 'grain') + slider('거칠기', 'roughness')
  if (settings.tip === 'taper') {
    body +=
      slider('필압 감도', 'sensitivity') +
      slider('최소 굵기', 'minimum', 1) +
      slider('시작 가늘기', 'taperStart') +
      slider('끝 가늘기', 'taperEnd')
  }
  if (settings.tip === 'flat') {
    body +=
      slider('펜촉 각도', 'nibAngle', 0, 180, '°', 1) +
      range(
        '납작함',
        (1 - settings.aspect) * 100,
        (v) => update({ aspect: 1 - v / 100 }),
        0,
        95,
        '%',
        end,
      )
  }
  if (drawing && s.pen.penMode === 'line') body += note('Shift를 누르고 그리면 15° 간격으로 맞춥니다.')
  return body
}
