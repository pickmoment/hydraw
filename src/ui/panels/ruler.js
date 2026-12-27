import { newRuler, rulerForms, adjustableHeight } from '../../input/sketch-ruler.js'
import { rulerKinds } from '../tool-labels.js'
import { defaultPerspective } from '../../input/perspective.js'

const symbols = {
  straight: 'M2 7H22V17H2ZM6 7V11M10 7V10M14 7V11M18 7V10',
  triangle: 'M3 3V21H21ZM7 13V17H11Z',
  shape: 'M13 14A6 6 0 1 1 14 13M11 11H21V21H11Z',
  curve: 'M2 18C3 -9 21 33 22 6M2 18L6 19M18 5L22 6',
  perspective: 'M2 5L22 19M2 19L22 5M2 12H22M6 4V20M18 4V20',
}

export function rulerSettings({ state: s, input }, controls, perspectiveSettings) {
  const { cmd, note, row, sel, range, checkbox, reopen } = controls
  const r = s.ruler
  function update(props, refresh = false) {
    s.ruler = { ...s.ruler, ...props }
    input.sketch.clear()
    input.overlay()
    if (refresh) reopen()
  }
  function choose(kind) {
    if (kind === 'perspective' && !s.perspective.length) s.perspective = defaultPerspective(1)
    const next = newRuler(s, kind)
    update({ ...next, x: r.x, y: r.y }, true)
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
  if (forms) html += sel('자 모양', forms, r.form, (form) => update({ form }, true))
  html += row(
    cmd('전체 그리기', input.sketch.stampRuler, 'primary grow') +
      cmd('자 초기화', () => update(newRuler(s, r.kind), true), 'soft'),
  )
  html += note(
    straight
      ? '위·아래 눈금을 따라 선을 긋고, 가운데를 끌어 옮기세요. 양쪽 끝으로 길이와 각도를 조절합니다. 전체 그리기는 윗선을 그립니다.'
      : '테두리를 따라 원하는 구간만 그리세요. 빈 곳을 끌면 자가 움직이고 손잡이로 회전과 크기를 조절할 수 있어요.',
  )
  if (r.form === 'polygon') html += range('변의 수', r.sides, (sides) => update({ sides }), 3, 12, '개')
  const max = Math.ceil(2 * Math.hypot(s.doc.width, s.doc.height))
  html += range(straight ? '길이' : '너비', r.w, (w) => update({ w }), 1, max, 'px')
  if (adjustableHeight(r)) html += range('높이', r.h, (h) => update({ h }), 1, max, 'px')
  html +=
    '<label class="line option">각도 잠금' +
    checkbox(r.locked, (locked) => update({ locked }, true)) +
    '</label>'
  if (!r.locked) {
    html += range('각도', r.angle, (angle) => update({ angle }), -180, 180, '°')
    html +=
      '<div class="segment">' +
      [0, 15, 30, 45, 90].map((angle) => cmd(angle + '°', () => update({ angle }, true))).join('') +
      '</div>'
  }
  return html
}
