// Deposit the requested edge opacity at the outer limit and distribute
// the remaining coverage evenly across the ramp, sampled at half steps.
export function edgeBands({ offset = 0, fade = 0, edgeAlpha = 0, stroke, clip, width }) {
  if (stroke && !clip) {
    offset = width / 2
    fade = Math.min(fade, offset)
  }
  const count = Math.min(64, Math.max(1, Math.ceil(fade)))
  const outer = [],
    inner = []
  function band(distance, before, after) {
    if (after === before) return
    if (distance > 0) outer.push({ width: 2 * distance, opacity: (after - before) / (1 - before) })
    if (distance < 0) inner.unshift({ width: -2 * distance, opacity: (after - before) / after })
  }
  if (!fade) band(offset, 0, 1)
  else {
    band(offset, 0, edgeAlpha)
    const alpha = (j) => edgeAlpha + (1 - edgeAlpha) * (j / count)
    for (let j = 0; j < count; j++) band(offset - (fade * (j + 0.5)) / count, alpha(j), alpha(j + 1))
  }
  return { outer, inner }
}

export const hardEdge = Object.freeze({ fade: 0, remaining: 0 })
export const isSoftCut = (edge) => !!(edge?.fade || edge?.remaining)

export function edgeScale(item) {
  if (!item?.m) return 1
  const [a, b, c, d] = item.m
  return Math.sqrt(Math.abs(a * d - b * c)) || 1
}
