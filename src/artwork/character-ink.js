// Keep a contour per stroke. A paired feature is drawn on the left half of
// a 100-unit grid, using absolute coordinate pairs (M, L, Q, C, Z).
function reflect(d) {
  return d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${+(100 - x).toFixed(3)} ${y}`)
}

export const twins = (...left) => [...left, ...left.map(reflect)]

export function oval(x, y, rx, ry = rx) {
  const p = (a, b) => `${+(x + rx * a).toFixed(3)} ${+(y + ry * b).toFixed(3)}`
  const k = 0.552285
  return `M${p(-1, 0)}C${p(-1, -k)} ${p(-k, -1)} ${p(0, -1)}C${p(k, -1)} ${p(1, -k)} ${p(1, 0)}C${p(1, k)} ${p(k, 1)} ${p(0, 1)}C${p(-k, 1)} ${p(-1, k)} ${p(-1, 0)}Z`
}

export function catalog(category) {
  const items = []
  function section(section, width, slot) {
    return (id, name, tags, dividers, options) => {
      items.push({ id: 'ch-' + id, name, category, section, tags, dividers, width, slot, ...options })
    }
  }
  function preset(id, name, tags, width, pieces, slot = 'head') {
    const assembly = pieces.map(([part, x, y, w]) => ({ id: 'ch-' + part, x, y, w }))
    items.push({ id: 'ch-' + id, name, category, section: '조합', tags, width, slot, assembly })
  }
  return { items, section, preset }
}
