import { hasLook } from './materials.js'
import { lookTile } from './tiles.js'

const colors = new Map()
let probe
function rgba(color) {
  if (colors.has(color)) return colors.get(color)
  let channels
  if (/^#[0-9a-f]{6}$/i.test(color)) {
    const n = parseInt(color.slice(1), 16)
    channels = [n >> 16, (n >> 8) & 255, n & 255, 255]
  } else {
    // Imported SVGs may use CSS names, shorthand hex or translucent colors.
    if (!probe) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      probe = canvas.getContext('2d', { willReadFrequently: true })
    }
    probe.clearRect(0, 0, 1, 1)
    probe.fillStyle = color
    probe.fillRect(0, 0, 1, 1)
    channels = probe.getImageData(0, 0, 1, 1).data
  }
  if (colors.size >= 1024) colors.clear()
  colors.set(color, channels)
  return channels
}

const clamp = (v) => Math.max(0, Math.min(255, v))
function tint(color, look, strength) {
  const [r, g, b, alpha] = rgba(color)
  const light = r * 0.24 + g * 0.68 + b * 0.08
  const tone = (saturation, contrast, offsets) =>
    [r, g, b].map((v, i) => 128 + (light - 128) * contrast + (v - light) * saturation + offsets[i])
  const levels = (values, step) => values.map((v) => Math.round(clamp(v) / step) * step)
  function palette() {
    switch (look) {
      case 'flat':
        return levels(tone(1.06, 0.82, [17, 11, 18]), 51).map((v) => 23 + v * 0.87)
      case 'cel':
        return tone(1.32, 1.1, [15, 8, 12])
      case 'impression':
        return tone(1.16, 0.9, [18, 15, 24])
      case 'dots':
        return tone(1.5, 1.12, [0, 3, 10])
      case 'wash':
        return tone(0.1, 1, [-13, -7, -4])
      case 'urban': {
        // Lift midtones towards the paper while keeping dark pen marks legible.
        const t = light / 255
        const wash = t + 0.68 * t * (1 - t)
        const pigment = (value, ink, paper) => ink + (paper - ink) * wash + (value - light) * 0.75
        return [pigment(r, 32, 255), pigment(g, 40, 250), pigment(b, 52, 237)]
      }
      case 'storybook':
        return tone(0.82, 0.79, [35, 20, 11])
      case 'pop':
        return levels(tone(2, 1.38, [26, -11, 7]), 85)
      case 'vintage':
        return tone(0.56, 0.82, [37, 9, -25])
      case 'mosaic':
        return tone(1.5, 1.16, [-11, -4, 9])
      case 'print':
        return light < 123 ? [26, 32, 45] : [248, 225, 174]
      case 'pixel':
        return levels(tone(1.28, 1.15, [1, 1, 17]), 36)
    }
  }
  const target = palette()
  const hex = [r, g, b].map((v, i) =>
    Math.round(v + (clamp(target[i]) - v) * strength)
      .toString(16)
      .padStart(2, '0'),
  )
  return { color: '#' + hex.join(''), alpha: alpha / 255 }
}

// Recolor the original endpoints, keeping the gradient and its alpha editable.
// The coat's palette runs first and the document palette runs last.
export function applyLooks(p, board) {
  if (!hasLook(p) && !hasLook(board)) return p
  const paint = { ...p }
  for (const source of [p, board]) {
    if (!hasLook(source)) continue
    const { look, lookStrength = 0.5 } = source
    const start = tint(paint.color, look, lookStrength)
    paint.color = start.color
    if (paint.gradient) {
      const gradient = paint.gradient
      const end = tint(gradient.end, look, lookStrength)
      paint.gradient = {
        ...gradient,
        end: end.color,
        startAlpha: (gradient.startAlpha ?? 1) * start.alpha,
        endAlpha: (gradient.endAlpha ?? 1) * end.alpha,
      }
      if (look === 'flat') {
        // Suppress the tonal ramp while preserving its transparency.
        const left = rgba(start.color)
        const right = rgba(end.color)
        const mix = (a, b) =>
          '#' +
          [0, 1, 2]
            .map((i) =>
              Math.round(a[i] + ((b[i] - a[i]) * lookStrength) / 2)
                .toString(16)
                .padStart(2, '0'),
            )
            .join('')
        paint.color = mix(left, right)
        paint.gradient.end = mix(right, left)
      }
    } else if (start.alpha !== 1) paint.coatOpacity = (paint.coatOpacity ?? 1) * start.alpha
  }
  return paint
}

// Inner outlines never enlarge the shape or close holes in the drawing.
const outlines = {
  cel: ['#231d42', 4, 0.85],
  urban: ['#202834', 1.65, 0.89],
  storybook: ['#743823', 3, 0.65],
  pop: ['#130d29', 7, 1],
  print: ['#201d31', 5, 0.94],
}
export function addLook(layers, source, p, geometry, transform) {
  if (!hasLook(source)) return
  const { look, lookStrength: strength = 0.5 } = source
  if (look === 'flat') return
  if (look === 'cel') {
    const { x, y, w, h } = geometry.inkBounds
    const line = [x, y, x + w, y + h]
    // Paired stops give a hard light boundary at any export resolution.
    const stops = [
      [0, '#fff6d1', 0.73],
      [0.26, '#fff6d1', 0.73],
      [0.26, '#fff6d1', 0],
      [0.61, '#322159', 0],
      [0.61, '#322159', 0.58],
      [1, '#322159', 0.58],
    ]
    layers.push({ line, stops, strength })
  } else {
    // The page-wide pattern stays continuous across neighboring shapes.
    const matrix = transform ? new DOMMatrix(transform).inverse() : undefined
    const opacity = look === 'urban' && p.stroke ? strength * 0.25 : strength
    layers.push({ tile: lookTile(look), matrix, strength: opacity })
  }
  if (outlines[look] && !p.stroke) {
    const [color, width, alpha] = outlines[look]
    layers.push({ color, width, strength: strength * alpha })
  }
}
