export function primitiveSettings({ state: s, input }, { cmd, row, range, note, rule, reopen }) {
  function choose(kind) {
    s.primitive = kind
    s.selected = null
    input.overlay()
    reopen()
  }
  const shapes = { rect: '네모', circle: '원', polygon: '다각형', star: '별' }
  let body =
    rule +
    '<h3>기본 도형</h3>' +
    row(
      Object.entries(shapes)
        .map(([key, label]) =>
          cmd(
            label,
            () => choose(key),
            (s.primitive === key ? 'active' : 'soft') + ' grow',
            '기본 도형 · ' + (key === 'rect' ? '직사각형' : label),
          ),
        )
        .join(''),
    )
  if (!s.primitive) return body
  if (s.primitive === 'polygon' || s.primitive === 'star')
    body += range(
      s.primitive === 'star' ? '별 꼭짓점' : '변 개수',
      s.sides,
      (v) => {
        s.sides = v
        input.overlay()
      },
      3,
      16,
      '개',
    )
  return (
    body +
    range(
      '기본 크기',
      s.blob,
      (v) => {
        s.blob = v
        input.overlay()
      },
      16,
      480,
      ' px',
    ) +
    note('중심을 누르거나 바깥으로 드래그하세요. 도형마다 따로 선택할 수 있어요.') +
    cmd('도형 브러시로 돌아가기', () => choose(''), 'soft')
  )
}
