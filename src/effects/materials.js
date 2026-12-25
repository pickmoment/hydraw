export const boards = {
  plain: { name: '기본', color: '#ffffff' },
  drawing: { name: '도화지', color: '#faf8f2' },
  coldpress: { name: '수채화지', color: '#fffaf0' },
  canvas: { name: '캔버스', color: '#efe6d6' },
  kraft: { name: '크라프트지', color: '#c99763' },
  hanji: { name: '한지', color: '#f6efda' },
  wood: { name: '나무판', color: '#dca772' },
}

export const media = {
  plain: { name: '기본', tooth: 0 },
  watercolor: { name: '수채화', tooth: 0.85 },
  wetwash: { name: '수채 번짐', tooth: 0.9, paperGaps: true },
  hatch: { name: '해칭', tooth: 0.5, paperGaps: true },
  crosshatch: { name: '교차 해칭', tooth: 0.55, paperGaps: true },
  pencil: { name: '색연필', tooth: 1 },
  crayon: { name: '크레용', tooth: 1.3 },
  oil: { name: '유화', tooth: 0.35 },
  pastel: { name: '파스텔', tooth: 1.1 },
  marker: { name: '마카', tooth: 0.18 },
  ink: { name: '먹물', tooth: 0.62 },
  charcoal: { name: '목탄', tooth: 1.23 },
  airbrush: { name: '에어브러시', tooth: 0.15 },
  gouache: { name: '과슈', tooth: 0.44 },
}

export const looks = {
  plain: { name: '기본' },
  flat: { name: '플랫' },
  cel: { name: '셀 채색' },
  impression: { name: '인상주의' },
  dots: { name: '점묘화' },
  wash: { name: '수묵화' },
  urban: { name: '어반 스케치' },
  storybook: { name: '동화책' },
  pop: { name: '팝아트' },
  vintage: { name: '빈티지' },
  mosaic: { name: '모자이크' },
  print: { name: '판화' },
  pixel: { name: '픽셀 아트' },
}

export function hasLook(source) {
  return source?.look && source.look !== 'plain' && source.lookStrength !== 0
}

// Keep the document finish out of the persisted board and individual paints.
export function styledBoard(doc) {
  if (!hasLook(doc)) return doc.board
  return { kind: 'plain', ...doc.board, look: doc.look, lookStrength: doc.lookStrength ?? 0.5 }
}

export function newBoard(kind) {
  return { kind, strength: 0.55, scale: 1, angle: 315, shadow: 0.45 }
}

export function boardResponse(board, medium) {
  if (!board || board.kind === 'plain') return 0
  return board.strength * media[medium].tooth
}
