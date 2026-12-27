// Approximate the overlap of a cool blue and a yellow pigment in the green
// part of the spectrum. A straight RGB average loses that overlap, turning
// even a saturated blue and yellow into grey. Leave tints and shades alone.
function yellow([r, g, b]) {
  return Math.max(0, Math.min(r, g) - b)
}

function blue([r, , b]) {
  return Math.max(0, b - r)
}

export function mixPigments(a, b, t) {
  const overlap = Math.min(yellow(a), blue(b)) + Math.min(yellow(b), blue(a))
  const green = overlap * 4 * t * (1 - t)
  return a.map((value, i) =>
    Math.round(
      Math.min(255, Math.max(0, value + (b[i] - value) * t + (i === 1 ? 0.08 : -0.36) * green)),
    ),
  )
}
