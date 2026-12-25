// Sweep an elliptical section around a bend in the XY plane. As the bend
// straightens, keep both ends tangent to the requested width and height.
export function pipeMesh(item, { circle, sides, vertex, band, crossSection, w, h, d }) {
  const radius = item.thickness ?? 0.38
  const half = ((1 - (item.taper ?? 0)) * Math.PI) / 4
  const start = Math.PI / 4 - half
  const x0 = 1 - radius * Math.cos(start)
  const y0 = -1 + radius * Math.sin(start)
  const middle = (x0 + y0) / 2
  const span = (x0 - y0) / 2
  const steps = sides / 4
  let previous
  for (let i = 0; i <= steps; i++) {
    const t = (2 * i) / steps - 1
    const a = t * half
    const along = half ? (span * Math.sin(a)) / Math.sin(half) : span * t
    const rise = half ? (span * (Math.cos(a) - Math.cos(half))) / Math.sin(half) : 0
    const x = middle - along + rise,
      y = middle + along + rise
    const nx = radius * Math.cos(Math.PI / 4 + a)
    const ny = radius * Math.sin(Math.PI / 4 + a)
    const ring = circle.map(([u, v]) => vertex(w * (x + nx * u), h * (y + ny * u), d * v))
    if (previous) band(previous, ring)
    else band(Array(sides).fill(vertex(w * x, h * y, 0)), ring, 1)
    if (i === steps) band(ring, Array(sides).fill(vertex(w * x, h * y, 0)), 2)
    if (i % (steps / 4) === 0) crossSection(ring)
    previous = ring
  }
}
