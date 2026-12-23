const defaultStyle = {
  dash: 'solid',
  cap: 'round',
  join: 'round',
  sensitivity: 0,
  minimum: 0.1,
  taperStart: 0,
  taperEnd: 0,
  nibAngle: 0,
  aspect: 1,
  grain: 0,
  roughness: 0,
}

export const penPresets = {
  round: { label: '기본 펜', size: 12, opacity: 1 },
  pencil: { label: '연필', size: 5, opacity: 0.86, style: { grain: 0.65, roughness: 0.4 } },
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

const legacyFields = {
  round: ['dash', 'cap', 'join'],
  pencil: ['roughness'],
  taper: ['sensitivity', 'minimum', 'taperStart', 'taperEnd'],
  flat: ['nibAngle', 'aspect'],
}

// Older strokes stored dormant values for the other tips alongside the active ones.
export function getPenStyle(item) {
  if (item.penStyle) return item.penStyle
  const tip = Object.hasOwn(penPresets, item.tip) ? item.tip : 'round'
  const style = { ...defaultStyle, ...penPresets[tip].style }
  for (const key of legacyFields[tip] ?? []) style[key] = item[key] ?? style[key]
  style.grain = (tip === 'pencil' ? item.grain : item.texture) ?? 0
  return style
}

export const variableWidth = ({ sensitivity, taperStart, taperEnd, roughness }) =>
  !!(sensitivity || taperStart || taperEnd || roughness)
