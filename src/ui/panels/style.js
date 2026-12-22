const presetNames = { none: '원본', paper: '수채화 종이', riso: '리소그래프', cut: '페이퍼컷' }

export function stylePanel({ state, commit, paint }, { cmd, reopen, range, segment, rule }) {
  const style = state.doc.style
  let body =
    '<div class="presets">' +
    Object.entries(presetNames)
      .map(([k, v]) =>
        cmd(
          '<canvas></canvas>' + v,
          () => {
            style.preset = k
            commit()
            reopen()
          },
          style.preset === k ? 'active' : '',
        ),
      )
      .join('') +
    '</div>'
  const slider = (key, label) =>
    range(
      label,
      key === 'angle' ? style[key] : style[key] * 100,
      (v) => {
        style[key] = key === 'angle' ? v : v / 100
        paint()
      },
      0,
      key === 'angle' ? 360 : 100,
      key === 'angle' ? '°' : '%',
      commit,
    )
  if (['paper', 'riso'].includes(style.preset)) body += slider('grain', '입자 거칠기')
  if (['paper', 'cut'].includes(style.preset))
    body += slider('depth', style.preset === 'cut' ? '종이 간격' : '종이 요철')
  if (['riso', 'cut'].includes(style.preset))
    body += slider('offset', style.preset === 'cut' ? '그림자 거리' : '색판 어긋남')
  body +=
    rule +
    '<h3>자동 명암</h3>' +
    segment(
      { off: '끔', on: '부드럽게', cel: '셀 셰이딩' },
      style.shade || style.highlight ? (style.cel ? 'cel' : 'on') : 'off',
      (k) => {
        style.cel = k === 'cel'
        style.shade = k === 'off' ? 0 : 0.55
        style.highlight = k === 'off' ? 0 : 0.35
        commit()
      },
    )
  if (style.shade || style.highlight || style.preset === 'cut')
    body += slider('angle', '광원 방향') + slider('softness', '부드러움')
  if (style.shade || style.highlight)
    body += slider('shade', '그림자') + slider('highlight', '하이라이트')
  return body
}

export function drawStylePreviews({ panel }) {
  panel.querySelectorAll('canvas').forEach((c, j) => {
    c.width = 220
    c.height = 120
    const g = c.getContext('2d')
    g.fillStyle = '#fff4dc'
    g.fillRect(0, 0, 220, 120)
    if (j === 3) {
      g.shadowColor = '#53403e77'
      g.shadowBlur = 9
      g.shadowOffsetY = 7
    }
    for (const [k, col] of ['#ff9b72', '#6678d6', '#67caab'].entries()) {
      g.fillStyle = col
      g.beginPath()
      g.arc(58 + k * 50, 40 + (k === 1 ? 50 : 26), 41, 0, 7)
      g.fill()
      if (j === 2) {
        g.strokeStyle = '#ea497799'
        g.lineWidth = 5
        g.stroke()
      }
    }
    if (j === 1 || j === 2)
      for (let n = 0; n < 5500; n++) {
        g.fillStyle = n % 2 ? '#fff5' : '#2914491a'
        g.fillRect(Math.random() * 220, Math.random() * 120, j, j)
      }
  })
}
