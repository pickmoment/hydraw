function camera({ yaw = 0, pitch = 0 }) {
  const [a, b] = [yaw, pitch].map((degrees) => (degrees * Math.PI) / 180)
  const c = Math.cos(a),
    s = Math.sin(a),
    u = Math.cos(b),
    v = Math.sin(b)
  return {
    rotate([x, y, z]) {
      const t = s * x + c * z
      return [c * x - s * z, u * y - v * t, v * y + u * t]
    },
    unrotate(x, y, z) {
      const t = u * z - v * y
      return [c * x + s * t, u * y + v * z, c * t - s * x]
    },
  }
}

export const projectionScale = (view, z) =>
  (view.zoom ?? 1) / Math.max(0.15, 1 - (z * (view.perspective ?? 0)) / 900)

export function projector(view = {}) {
  const { rotate } = camera(view)
  return (point) => {
    const [x, y, z] = rotate(point)
    const k = projectionScale(view, z)
    // z * k is affine in projected coordinates, for depth interpolation.
    return [300 + x * k, 250 - y * k, z, z * k]
  }
}

export const projectPoint = (point, view) => projector(view)(point).slice(0, 3)

export function screenDelta(dx, dy, view = {}, depth = 0) {
  const k = projectionScale(view, depth)
  return camera(view).unrotate(dx / k, -dy / k, 0)
}

export function vanishingPoints(view = {}) {
  if (!view.perspective) return []
  const { rotate } = camera(view)
  const f = (900 * (view.zoom ?? 1)) / view.perspective
  return [
    [1, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
  ]
    .map(rotate)
    .filter(([, , z]) => Math.abs(z) > 1e-8)
    .map(([x, y, z]) => ({ x: 300 - (x * f) / z, y: 250 + (y * f) / z }))
}

export function lightDirection(view = {}) {
  const a = ((view.light ?? 315) * Math.PI) / 180
  return camera(view).unrotate(Math.sin(a) * 0.88, Math.cos(a) * 0.88, Math.sqrt(1 - 0.88 ** 2))
}
