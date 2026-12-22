export const defaultSize = Object.freeze({ width: 1200, height: 900 })
export const maxSide = 4096

export function validSize({ width, height }) {
  return [width, height].every((n) => Number.isInteger(n) && n >= 1 && n <= maxSide)
}

export function sameSize(a, b) {
  return a.width === b.width && a.height === b.height
}

export function placement(from, to, mode = 'fit') {
  const scale = mode === 'canvas' ? 1 : Math.min(to.width / from.width, to.height / from.height)
  return {
    scale,
    x: (to.width - from.width * scale) / 2,
    y: (to.height - from.height * scale) / 2,
  }
}
