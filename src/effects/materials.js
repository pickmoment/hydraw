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
  pencil: { name: '색연필', tooth: 1 },
  crayon: { name: '크레용', tooth: 1.3 },
  oil: { name: '유화', tooth: 0.35 },
  pastel: { name: '파스텔', tooth: 1.1 },
  marker: { name: '마카', tooth: 0.18 },
}

export function newBoard(kind) {
  return { kind, strength: 0.55, scale: 1, angle: 315, shadow: 0.45 }
}

export function boardResponse(board, medium) {
  if (!board || board.kind === 'plain') return 0
  return board.strength * media[medium].tooth
}
