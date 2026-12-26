// SVG import preserves CSS color names. Canvas serializes opaque sRGB
// colors as six-digit hex, leaving translucent paint distinguishable.
let probe
export function pigment(color) {
  if (/^#[\da-f]{6}$/i.test(color)) return color.toLowerCase()
  if (/^#[\da-f]{3}$/i.test(color)) return color.toLowerCase().replace(/[\da-f]/g, '$&$&')
  if (typeof document === 'undefined') return color
  probe ??= document.createElement('canvas').getContext('2d')
  probe.fillStyle = 'transparent'
  probe.fillStyle = color
  return probe.fillStyle
}

export function faceColorKey(item, source) {
  const g = source.gradient
  return JSON.stringify([
    pigment(source.fill),
    item.opacity ?? 1,
    source.coatOpacity ?? 1,
    g && [g.type, g.end.toLowerCase(), g.startAlpha ?? 1, g.endAlpha ?? 1],
  ])
}

// A project can store CSS colors. The picker edits their RGB components.
export function pickerHex(color) {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
}

// Canvas and SVG both use item-local coordinates, before the object's matrix.
// Project all four corners onto the color axis to cover a rotated rectangle.
export function gradientLine({ x, y, w, h }, { type, angle, x1, y1, x2, y2 }) {
  if (x1 != null)
    return type === 'radial' ? [x1, y1, Math.max(0.001, Math.hypot(x2 - x1, y2 - y1))] : [x1, y1, x2, y2]
  const cx = x + w / 2
  const cy = y + h / 2
  if (type === 'radial') return [cx, cy, Math.max(0.001, Math.max(w, h) / 2)]
  const radians = (angle * Math.PI) / 180
  const dx = Math.cos(radians)
  const dy = Math.sin(radians)
  const r = Math.max(0.001, (Math.abs(w * dx) + Math.abs(h * dy)) / 2)
  return [cx - r * dx, cy - r * dy, cx + r * dx, cy + r * dy]
}
