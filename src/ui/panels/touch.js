import { paintSample } from './board.js'

export function touchSettings(
  { state, input },
  { preview, range, note, drawPreviews },
  sampleState = state,
) {
  const points = Array.from({ length: 25 }, (_, i) => ({
    x: 20 + i * 8.7,
    y: 36 + Math.cos(i / 3) * 10,
  }))
  function sample(c) {
    paintSample(c, sampleState, {
      d: 'M0 0H250V72H0Z',
      touches: [{ points, width: state.touchSize, strength: state.touchStrength }],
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
    '<div class="touch-preview" role="img" aria-label="붓결 미리보기">' +
    preview(sample, 500, 144) +
    '</div>' +
    (sampleState.fillStyle.medium === 'plain' || !sampleState.fillStyle.strength
      ? note('채우기에서 재료를 고르고 재료 강도를 올리면 붓결 미리보기에 반영돼요.')
      : note('채색 재료를 적용한 면을 문질러 붓결을 바꿔요.'))
  )
}
