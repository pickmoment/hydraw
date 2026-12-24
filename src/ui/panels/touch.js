import { drawItem } from '../../scene/canvas.js'

export function touchSettings({ state }, { preview, range, note, drawPreviews }) {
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
    '<div class="touch-preview" role="img" aria-label="유화 붓결 미리보기">' +
    preview(sample, 500, 144) +
    '</div>' +
    range(
      '크기',
      state.touchSize,
      (v) => {
        state.touchSize = v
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
        drawPreviews()
      },
      1,
      100,
      '%',
    ) +
    note('화풍을 적용한 면을 쓸어 보세요. 칠한 색은 유지하고 붓결만 드래그 방향으로 정돈합니다.')
  )
}
