export const defaultFeel = Object.freeze({ pressure: 1, speed: 1, texture: 1, smoothing: 0 })

// Mouse and finger input have no reliable pressure. Scale the variation around
// the medium's starting width so zero response also keeps the first dab even.
export function speedPressure(target, initial, response) {
  if (response === 1) return target
  return Math.min(1, Math.max(0, initial + (target - initial) * response))
}

// Filter raw pen pressure before any interpolation between input samples.
// Limit lag to 12 paper pixels even during a fast sweep. Filter time with
// position so the final catch-up segment has a meaningful speed.
export function strokeInput(engine, feel, first, guided) {
  const smooth = guided ? 0 : feel.smoothing
  const pressure = (p) => (p.p == null || feel.pressure === 1 ? p : { ...p, p: p.p ** feel.pressure })
  let previous = pressure(first)
  let end
  return {
    first: previous,
    move(point) {
      const p = pressure(point)
      if (!smooth) return engine.move(p)
      const dx = p.x - previous.x
      const dy = p.y - previous.y
      const dt = Math.max(1, p.time - (end ?? previous).time)
      const t = Math.max(dt / (dt + 48 * smooth), 1 - (12 * smooth) / Math.max(0.01, Math.hypot(dx, dy)))
      end = p
      previous = {
        x: previous.x + t * dx,
        y: previous.y + t * dy,
        time: previous.time + t * (p.time - previous.time),
        p: p.p,
      }
      engine.move(previous)
    },
    finish() {
      if (end) engine.move(end)
    },
  }
}
