import { newRuler, rulerForms, rulerGeometry } from '../../input/sketch-ruler.js'
import { adjustableHeight, circularForm } from '../../geometry/ruler-forms.js'
import { rulerKinds } from '../tool-labels.js'
import { defaultPerspective } from '../../input/perspective.js'

const symbols = {
  straight: 'M2 7H22V17H2ZM6 7V11M10 7V10M14 7V11M18 7V10',
  triangle: 'M3 3V21H21ZM7 13V17H11Z',
  shape: 'M13 14A6 6 0 1 1 14 13M11 11H21V21H11Z',
  curve: 'M2 18C3 -9 21 33 22 6M2 18L6 19M18 5L22 6',
  perspective: 'M2 5L22 19M2 19L22 5M2 12H22M6 4V20M18 4V20',
}

function sample(r) {
  const { edges, bounds } = rulerGeometry(r)
  const size = Math.max(bounds.width, bounds.height) * 1.15
  const { x, y } = bounds.center
  const fill = r.kind === 'curve' ? 'none' : 'currentColor'
  return `<svg aria-hidden="true" viewBox="${x - size / 2} ${y - size / 2} ${size} ${size}">
    <path d="${edges.join(' ')}" fill="${fill}" fill-opacity=".15" fill-rule="evenodd"
      stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
  </svg>`
}

function formSettings(r, { range, cmd, checkbox }, update) {
  const field = (name, key, min, max, unit = '%') =>
    range(name, r[key], (value) => update({ [key]: value }), min, max, unit)
  const choices = (name, entries) =>
    `<div class="segment" role="group" aria-label="${name}">${entries.join('')}</div>`
  if (circularForm(r.form)) {
    return (
      field('중심각', 'sweep', 1, 360, '°') +
      choices(
        '중심각 선택',
        [45, 90, 180, 270, 360].map((sweep) =>
          cmd(sweep + '°', () => update({ sweep }, true), '', '중심각 ' + sweep + '°'),
        ),
      ) +
      (r.form === 'sector' ? field('안쪽 반지름', 'hole', 0, 95) : '')
    )
  }
  switch (r.form) {
    case 'custom':
      return (
        field('꼭짓점 위치', 'apex', 0, 100) +
        choices(
          '꼭짓점 맞춤',
          ['왼쪽', '가운데', '오른쪽'].map((label, i) =>
            cmd(label, () => update({ apex: i * 50 }, true)),
          ),
        )
      )
    case 'round':
      return (
        field('모서리 둥글기', 'corner', 0, 50) +
        choices(
          '둥글게 할 모서리',
          ['왼쪽 위', '오른쪽 위', '오른쪽 아래', '왼쪽 아래'].map((name, i) => {
            const on = r.corners[i]
            const symbol = `<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
            <path transform="rotate(${i * 90} 10 10)" d="M4 16V10Q4 4 10 4H16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`
            return cmd(
              symbol,
              () => update({ corners: r.corners.with(i, !on) }, true),
              on ? 'active' : '',
              name + ' 모서리',
              false,
              on,
            )
          }),
        )
      )
    case 'trapezoid':
      return field('윗변 너비', 'topWidth', 1, 100)
    case 'slant':
      return field('기울기', 'slant', -90, 90)
    case 'polygon':
      return field('변의 수', 'sides', 3, 32, '개')
    case 'star':
      return field('꼭짓점 수', 'tips', 3, 32, '개') + field('안쪽 반지름', 'inner', 5, 95)
    case 'heart':
      return field('골 깊이', 'notch', 5, 60)
    case 'wave':
    case 'french':
      return (
        (r.form === 'wave' ? field('물결 수', 'waves', 1, 24, '개') : field('굽힘', 'bend', 0, 100)) +
        '<label class="line option">방향 반전' +
        checkbox(r.flip, (flip) => update({ flip })) +
        '</label>'
      )
    default:
      return ''
  }
}

export function rulerSettings({ state: s, input }, controls, perspectiveSettings) {
  const { cmd, note, row, sel, range, checkbox, reopen } = controls
  const r = s.ruler
  function update(props, refresh = false) {
    s.ruler = { ...s.ruler, ...props }
    input.sketch.clear()
    input.overlay()
    if (refresh) reopen()
    else {
      const preview = controls.$('.ruler-sample')
      if (preview) preview.innerHTML = sample(s.ruler)
    }
  }
  function choose(kind) {
    if (kind === 'perspective' && !s.perspective.length) s.perspective = defaultPerspective(1)
    s.rulerByKind ??= {}
    s.rulerByKind[s.ruler.kind] = s.ruler
    const next = s.rulerByKind[kind] ?? newRuler(s, kind)
    update({ ...next, x: s.ruler.x, y: s.ruler.y }, true)
  }
  let html = '<div class="ruler-kinds" role="group" aria-label="자 종류">'
  for (const [kind, name] of Object.entries(rulerKinds)) {
    const active = kind === r.kind
    const svg = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="${symbols[kind]}"/></svg>`
    html += cmd(
      svg + name,
      () => {
        if (!active) choose(kind)
      },
      active ? 'active' : '',
      '',
      false,
      active,
    )
  }
  html += '</div>'
  if (r.kind === 'perspective') return html + perspectiveSettings()
  const straight = r.kind === 'straight'
  const forms = rulerForms[r.kind]
  if (forms)
    html += row(
      `<div class="ruler-sample">${sample(r)}</div>` +
        sel('자 모양', forms, r.form, (form) => update({ form }, true)),
    )
  html += row(
    cmd('전체 그리기', input.sketch.stampRuler, 'primary grow') +
      cmd('자 초기화', () => update({ ...newRuler(s, r.kind), form: r.form }, true), 'soft'),
  )
  html += formSettings(r, controls, update)
  const max = Math.ceil(2 * Math.hypot(s.doc.width, s.doc.height))
  const width = straight
    ? '길이'
    : r.form === 'ellipseArc'
      ? '가로 지름'
      : circularForm(r.form)
        ? '지름'
        : '너비'
  html += range(width, r.w, (w) => update({ w }), 1, max, 'px')
  if (adjustableHeight(r))
    html += range(
      r.form === 'ellipseArc' ? '세로 지름' : '높이',
      r.h,
      (h) => update({ h }),
      1,
      max,
      'px',
    )
  html +=
    '<label class="line option">각도 잠금' +
    checkbox(r.locked, (locked) => update({ locked }, true)) +
    '</label>'
  if (!r.locked) {
    html += range(
      circularForm(r.form) ? '회전 각도' : '각도',
      r.angle,
      (angle) => update({ angle }),
      -180,
      180,
      '°',
    )
    html +=
      '<div class="segment">' +
      [0, 15, 30, 45, 90].map((angle) => cmd(angle + '°', () => update({ angle }, true))).join('') +
      '</div>'
  }
  return (
    html +
    note(
      straight
        ? '위·아래 눈금을 따라 선을 긋고, 가운데를 끌어 옮기세요. 양쪽 끝으로 길이와 각도를 조절합니다. 전체 그리기는 윗선을 그립니다.'
        : '테두리를 따라 원하는 구간만 그리세요. 빈 곳을 끌면 자가 움직이고 손잡이로 회전과 크기를 조절할 수 있어요.',
    )
  )
}
