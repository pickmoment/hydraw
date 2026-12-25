// One divider per stroke. Keep shared edges as single open strokes inside an outline.
export function catalog(category) {
  const items = []

  function group(section, slot) {
    return (id, name, width, tags, dividers, options = {}) => {
      items.push({
        id: 'w-' + id,
        name,
        category,
        section,
        width,
        tags,
        ...(slot && { slot }),
        dividers,
        ...options,
      })
    }
  }

  return { items, group }
}

export const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i))
export function oval(x, y, rx, ry = rx) {
  const a = rx * 0.552285
  const b = ry * 0.552285
  return `M${x - rx} ${y}C${x - rx} ${y - b} ${x - a} ${y - ry} ${x} ${y - ry}C${x + a} ${y - ry} ${x + rx} ${y - b} ${x + rx} ${y}C${x + rx} ${y + b} ${x + a} ${y + ry} ${x} ${y + ry}C${x - a} ${y + ry} ${x - rx} ${y + b} ${x - rx} ${y}Z`
}

export function box(x, y, w, h, r = 0) {
  const u = x + w,
    v = y + h
  if (!r) return `M${x} ${y}H${u}V${v}H${x}Z`
  return `M${x + r} ${y}H${u - r}Q${u} ${y} ${u} ${y + r}V${v - r}Q${u} ${v} ${u - r} ${v}H${x + r}Q${x} ${v} ${x} ${v - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`
}

// Local coordinates of each spoke have the origin at the centre, positive y pointing out.
export function radial(count, draw) {
  return repeat(count, (i) => {
    const a = (2 * Math.PI * i) / count
    const c = Math.cos(a),
      s = Math.sin(a)
    const point = (x, y) =>
      [x * c + y * s, x * s - y * c].map((v) => Math.round(v * 100) / 100).join(' ')
    return draw(point, i)
  })
}
export const polygon = (n, r = 50) => 'M' + radial(n, (p) => p(0, r)).join('L') + 'Z'
export const star = (n, r) => 'M' + radial(2 * n, (p, i) => p(0, i % 2 ? r : 50)).join('L') + 'Z'
export const pair = { pair: true }
