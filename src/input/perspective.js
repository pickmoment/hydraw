import { clamp, snapLine } from './coordinates.js'

export function defaultPerspective(count = 0) {
  return count === 0
    ? []
    : count === 1
      ? [{ x: 0.5, y: 0.4 }]
      : [
          { x: 0.08, y: 0.4 },
          { x: 0.92, y: 0.4 },
          { x: 0.5, y: 0.94 },
        ].slice(0, count)
}

export function rulerActive(s) {
  return (
    s.perspective?.length > 0 &&
    (s.sketching
      ? !s.eraseDivider &&
        (s.dividerMode === 'line' || (s.dividerMode === 'ruler' && s.ruler?.kind === 'perspective'))
      : s.tool === 'pen' && !s.tracing && s.pen.penMode === 'line')
  )
}

function points(s) {
  return s.perspective.map(({ x, y }) => ({ x: x * s.doc.width, y: y * s.doc.height }))
}

export function placeVanishingPoint(s, p, index) {
  const x = clamp(p.x / s.doc.width, 0, 1)
  const y = clamp(p.y / s.doc.height, 0, 1)
  const shared = s.perspective[index]?.vertical ? { x } : { y }
  s.perspective = s.perspective.map((point, i) =>
    i === index ? { ...point, x, y } : i < 2 && index < 2 ? { ...point, ...shared } : point,
  )
}

// Select the closest projected axis in either direction from the start.
// One-point perspective retains the front plane, two-point retains verticals.
export function ruledLine(s, start, end, shift) {
  if (shift) return snapLine(start, end)
  if (!rulerActive(s)) return end
  const axes = points(s).map((p) => [p.x - start.x, p.y - start.y])
  if (axes.length === 1) axes.push([1, 0])
  if (s.perspective.length <= 2) axes.push(s.perspective[0].vertical ? [1, 0] : [0, 1])
  let best = Infinity
  let result = end
  for (const [x, y] of axes) {
    const norm = x * x + y * y
    if (norm < 1e-8) continue
    const k = ((end.x - start.x) * x + (end.y - start.y) * y) / norm
    const candidate = { x: start.x + k * x, y: start.y + k * y }
    const error = Math.hypot(end.x - candidate.x, end.y - candidate.y)
    if (error < best) {
      best = error
      result = candidate
    }
  }
  return result
}

export function perspectiveGuide(s, px) {
  if (!rulerActive(s)) return ''
  const { width, height } = s.doc
  const origins = points(s)
  const colors = ['#8851c5', '#087f78', '#b45b26']
  return (
    '<g data-perspective="">' +
    origins
      .map(({ x, y }, i) => {
        const rays = []
        // A model's vanishing points often lie well outside the paper.
        // Fan the guides across the page instead of drawing a distant marker.
        if (x < 0 || y < 0 || x > width || y > height) {
          for (let j = 0; j < 4; j++) {
            const t = j / 4
            for (const [a, b] of [
              [t, 0],
              [1, t],
              [1 - t, 1],
              [0, 1 - t],
            ]) {
              const dx = a * width - x,
                dy = b * height - y
              const length = Math.hypot(width, height) / Math.hypot(dx, dy)
              rays.push(
                `M${a * width - dx * length} ${b * height - dy * length}l${2 * dx * length} ${2 * dy * length}`,
              )
            }
          }
          return `<path d="${rays.join('')}" stroke="${colors[i]}" fill="none" stroke-opacity=".22" stroke-width="${px}" stroke-dasharray="${4 * px} ${4 * px}"/>`
        }
        for (let j = 0; j < 16; j++) {
          const a = (j * Math.PI) / 8
          const dx = Math.cos(a),
            dy = Math.sin(a)
          const reach = (v, c, max) => (Math.abs(v) < 1e-8 ? Infinity : (v > 0 ? max - c : -c) / v)
          const length = Math.min(reach(dx, x, width), reach(dy, y, height))
          rays.push('M' + x + ' ' + y + 'l' + dx * length + ' ' + dy * length)
        }
        return `<g stroke="${colors[i]}"><path d="${rays.join('')}" fill="none" stroke-opacity=".34" stroke-width="${px}" stroke-dasharray="${4 * px} ${4 * px}"/><circle data-vanishing="${i}" cx="${x}" cy="${y}" r="${9 * px}" fill="white" stroke-width="${1.6 * px}"/><text x="${x}" y="${y + 4 * px}" text-anchor="middle" font-size="${11 * px}" font-weight="bold" stroke="none" fill="${colors[i]}">${i + 1}</text></g>`
      })
      .join('') +
    '</g>'
  )
}
