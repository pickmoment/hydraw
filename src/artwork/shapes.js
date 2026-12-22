// All points use the same 1200 × 900 artboard. Keep the artwork editable down
// to individual pen strokes, even for the tiny details in the illustrations.
export const ink = '#29303B',
  white = '#FFFFFF',
  cream = '#FFF8CE'
export const path = (d, fill = 'none', stroke = ink, width = 10) => ({ d, fill, stroke, width })
export const paint = (d, fill) => path(d, fill, 'none', 0)
export const line = (d, width = 8, stroke = ink) => path(d, 'none', stroke, width)
export const oval = (x, y, rx, ry, fill, stroke = 'none', width = 0) => {
  const a = rx * 0.5523,
    b = ry * 0.5523
  return path(
    `M${x - rx} ${y} c0 ${-b} ${rx - a} ${-ry} ${rx} ${-ry}
    c${a} 0 ${rx} ${ry - b} ${rx} ${ry} c0 ${b} ${a - rx} ${ry} ${-rx} ${ry}
    c${-a} 0 ${-rx} ${b - ry} ${-rx} ${-ry}Z`,
    fill,
    stroke,
    width,
  )
}
export const dot = (x, y, r, fill = ink) => oval(x, y, r, r, fill)
export const layer = (name, ...items) => ({ name, items })
