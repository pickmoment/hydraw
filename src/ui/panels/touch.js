import { drawItem } from '../../scene/canvas.js'

export function touchSettings({ state, input }, { preview, range, note, drawPreviews }) {
  const points = Array.from({ length: 25 }, (_, i) => ({
    x: 20 + i * 8.7,
    y: 36 + Math.cos(i / 3) * 10,
  }))
  function sample(c) {
    const g = c.getContext('2d')
    g.setTransform(2, 0, 0, 2, 0, 0)
    drawItem(g, {
      d: 'M0 0H250V72H0Z',
      fill: '#579891',
      medium: 'oil',
      strength: 0.9,
      touches: [{ points, width: state.touchSize / 2, strength: state.touchStrength }],
    })
  }
  return (
    range(
      '크기',
      state.touchSize,
      (v) => {
        state.touchSize = v
        input.updateDrawingCursor()
        drawPreviews()
      },
      4,
      240,
      ' px',
    ) +
    range(
      '강도',
      state.touchStrength * 100,
      (v) => {
        state.touchStrength = v / 100
        input.updateDrawingCursor()
        drawPreviews()
      },
      1,
      100,
      '%',
    ) +
    '<div class="touch-preview" role="img" aria-label="유화 붓결 미리보기">' +
    preview(sample, 500, 144) +
    '</div>' +
    note('화풍을 적용한 면을 쓸어 붓결을 바꿔요. 칠한 색은 그대로 유지됩니다.')
  )
}
