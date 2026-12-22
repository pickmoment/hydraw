export const presets = { none: 0, paper: 1, riso: 2, cut: 3 }
export const blendModes = [
  'source-over',
  'multiply',
  'overlay',
  'screen',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
  'lighter',
]
export const clamp = (value, fallback = 0) =>
  Math.min(1, Math.max(0, Number.isFinite(value) ? value : fallback))

export function normalizedStyle(style) {
  const angle = ((Number.isFinite(style.angle) ? style.angle : 315) * Math.PI) / 180
  const preset = Object.hasOwn(presets, style.preset) ? presets[style.preset] : presets.none
  return {
    preset,
    x: Math.cos(angle),
    y: Math.sin(angle),
    grain: clamp(style.grain),
    depth: clamp(style.depth),
    offset: clamp(style.offset),
    shade: clamp(style.shade),
    softness: clamp(style.softness, 0.5),
    highlight: clamp(style.highlight),
    cel: Boolean(style.cel),
  }
}
