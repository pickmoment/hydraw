export const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
export const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
export const point = (e) => ({ x: e.clientX, y: e.clientY })
