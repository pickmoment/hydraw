// The angle is the long edge of the tip, clockwise from the paper's x axis.
// The corner radius approximates the painted outline for the cursor.
const profiles = {
  watercolor: { flat: [0.32, 50], dry: [0.42, 50] },
  oil: { oilFlat: [0.38, 25], knife: [0.22, 0], scrape: [0.22, 0] },
  acrylic: { flat: [0.43, 25], knife: [0.26, 0] },
  gouache: { flat: [0.43, 25] },
  pastel: { charcoal: [0.54, 50] },
  print: { roller: [0.62, 0] },
}

export function nibShape({ medium, tip, brushAngle, followDirection, directionOffset }) {
  const profile = profiles[medium]?.[tip]
  if (!profile) return
  const [aspect, radius] = profile
  const angle = followDirection ? (directionOffset ?? 0) : (brushAngle ?? (tip === 'roller' ? 0 : 127))
  return { aspect, radius, angle }
}

// Preserve the original fixed slant and exact cardinal directions.
export function nibAxes(settings) {
  const shape = nibShape(settings)
  if (!shape) return { aspect: 1, ux: 1, uy: 0, vx: 0, vy: 1 }
  const { aspect, angle } = shape
  const radians = (angle * Math.PI) / 180
  const original = !settings.followDirection && angle === 127
  const ux = original ? -0.6 : angle === 90 ? 0 : Math.cos(radians)
  const uy = original ? 0.8 : angle === 180 ? 0 : Math.sin(radians)
  return { aspect, ux, uy, vx: uy, vy: -ux }
}

// Orient the first dab only once the direction is known. A tap still leaves
// one mark on release. The same axes drive every tile of a filtered segment.
export function followingBrush(engine, settings) {
  const axes = nibAxes(settings)
  const { ux, uy } = axes
  let last
  let started = false
  function start() {
    if (started) return
    engine.begin({ ...settings, axes }, last)
    started = true
  }
  return {
    begin(point) {
      last = point
    },
    move(p) {
      const dx = p.x - last.x
      const dy = p.y - last.y
      const distance = Math.hypot(dx, dy)
      if (!distance) return
      axes.ux = (dx * ux - dy * uy) / distance
      axes.uy = (dx * uy + dy * ux) / distance
      axes.vx = axes.uy
      axes.vy = -axes.ux
      this.direction = Math.atan2(dy, dx)
      start()
      engine.move(p)
      last = p
    },
    finish: start,
  }
}
