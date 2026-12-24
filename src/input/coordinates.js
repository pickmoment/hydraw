export const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
export const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
export const point = (e) => ({ x: e.clientX, y: e.clientY })

export function snapLine(start, end) {
  const step = Math.PI / 12
  const angle = Math.round(Math.atan2(end.y - start.y, end.x - start.x) / step) * step
  const r = dist(start, end)
  return { x: start.x + r * Math.cos(angle), y: start.y + r * Math.sin(angle) }
}
