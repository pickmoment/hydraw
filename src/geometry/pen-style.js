const defaultStyle = {
  dash: 'solid',
  cap: 'round',
  join: 'round',
  sensitivity: 0,
  minimum: 0.1,
  taperStart: 0,
  taperEnd: 0,
  nibAngle: 0,
  followDirection: false,
  directionOffset: 0,
  aspect: 1,
  grain: 0,
  roughness: 0,
  wobble: 0,
  skips: 0,
}

export const penPresets = {
  round: { label: '기본 펜', size: 12, opacity: 1 },
  pencil: { label: '연필', size: 5, opacity: 0.86, style: { grain: 0.65, roughness: 0.4 } },
  fountain: {
    label: '만년필',
    size: 3,
    opacity: 1,
    style: {
      sensitivity: 0.4,
      taperEnd: 0.35,
      grain: 0.55,
      roughness: 0.15,
      wobble: 0.5,
      skips: 0.45,
    },
  },
  taper: {
    label: '붓펜',
    size: 22,
    opacity: 1,
    style: { sensitivity: 0.85, taperStart: 0.6, taperEnd: 1 },
  },
  flat: { label: '캘리그래피', size: 26, opacity: 1, style: { nibAngle: 35, aspect: 0.2 } },
  marker: { label: '마커', size: 28, opacity: 0.72, style: { cap: 'square' } },
  highlight: { label: '형광펜', size: 42, opacity: 0.36, style: { cap: 'butt' } },
}

export const penStyleFields = Object.keys(defaultStyle)

export function presetPen(tip) {
  const { size, opacity, style } = penPresets[tip]
  return { tip, size, opacity, penStyle: { ...defaultStyle, ...style } }
}

export const penDefaults = { ...presetPen('round'), smoothing: 0.55 }

const between = (v, min, max) => Number.isFinite(v) && v >= min && v <= max
const fractions = ['sensitivity', 'minimum', 'taperStart', 'taperEnd', 'aspect', 'grain', 'roughness']

export function validPenSettings(pen) {
  const style = pen.penStyle
  return (
    typeof pen.tip === 'string' &&
    Object.hasOwn(penPresets, pen.tip) &&
    between(pen.size, 1, 180) &&
    between(pen.smoothing, 0, 1) &&
    between(pen.opacity, 0, 1) &&
    ['round', 'butt', 'square'].includes(style?.cap) &&
    ['round', 'miter', 'bevel'].includes(style.join) &&
    ['dot', 'dash', 'solid'].includes(style.dash) &&
    between(style.nibAngle, 0, 180) &&
    (style.followDirection === undefined || typeof style.followDirection === 'boolean') &&
    (style.directionOffset === undefined || between(style.directionOffset, 0, 180)) &&
    fractions.every((field) => between(style[field], 0, 1)) &&
    ['wobble', 'skips'].every((field) => style[field] === undefined || between(style[field], 0, 1))
  )
}

export const variableWidth = ({ sensitivity, taperStart, taperEnd, roughness, wobble, skips }) =>
  !!(sensitivity || taperStart || taperEnd || roughness || wobble || skips)
