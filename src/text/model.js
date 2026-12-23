// Keep the outline once. Offsets let an offline project split glyphs without
// having access to the original font, even when a glyph contains many contours.
export function textGeometry(spec, { d, parts, width, height }) {
  let offset = 0
  const ends = parts.map((part) => (offset += part.length))
  const item = { d, text: { ...spec, width, height, ends } }
  if (!validText(item)) throw Error('글자를 윤곽선으로 만들 수 없어요.')
  return item
}

export function validText({ text: t, d }) {
  const between = (n, a, b) => Number.isFinite(n) && n >= a && n <= b
  return (
    t &&
    typeof t.value === 'string' &&
    t.value.trim() &&
    t.value.length <= 1000 &&
    typeof t.fontId === 'string' &&
    /^[a-zA-Z0-9_-]{1,160}$/.test(t.fontId) &&
    between(t.size, 1, 1024) &&
    between(t.weight, 1, 1000) &&
    between(t.spacing, -100, 300) &&
    between(t.lineHeight, 0.5, 5) &&
    ['left', 'center', 'right'].includes(t.align) &&
    (t.boxWidth === null || between(t.boxWidth, 1, 16384)) &&
    between(t.width, 0.01, 1e7) &&
    between(t.height, 0.01, 1e7) &&
    Array.isArray(t.ends) &&
    t.ends.length <= 10000 &&
    t.ends.at(-1) === d.length &&
    t.ends.every((end, i) => {
      const start = i ? t.ends[i - 1] : 0
      return Number.isInteger(end) && end > start && d[start] === 'M'
    })
  )
}

export function vectorPieces(item, split) {
  const { text, ...shape } = item
  if (!split) return [shape]
  let offset = 0
  return text.ends.map((end, i) => {
    const d = item.d.slice(i ? text.ends[i - 1] : 0, end)
    const piece = { ...shape, id: crypto.randomUUID(), d }
    if (item.contourFills) {
      const count = d.split('M').length - 1
      piece.contourFills = item.contourFills.slice(offset, offset + count)
      offset += count
      if (piece.contourFills.every((color) => color === piece.contourFills[0])) {
        piece.fill = piece.contourFills[0]
        delete piece.contourFills
      }
    }
    return piece
  })
}
