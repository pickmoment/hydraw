import { defaultFeel, speedPressure } from './feel.js'
import { clamp, lerp, openSurface, rgb } from './media-surface.js'
import { paintStroke } from './media-brushes.js'
import { nibAxes } from './nib.js'
import { readPlate, stamp, spray, mosaic } from './media-patterns.js'

function randomSequence(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function createMedia(canvas) {
  let active, plate, moisture
  const stride = Math.ceil(canvas.width / 4)
  const dryingTime = 14000
  function damp(x, y, time) {
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return 0
    return clamp((moisture[(y >> 2) * stride + (x >> 2)] - time) / dryingTime)
  }

  function dab(point, distance) {
    const { medium, tip, size, load, last } = active
    const speed = last ? distance / Math.max(1, point.time - last.time) : 0
    const initial = medium === 'ink' ? 0.57 : 0.83
    const pressure =
      point.p ??
      (last
        ? lerp(last.p, speedPressure(0.31 + 0.69 / (1 + speed * 0.6), initial, active.feel.speed), 0.49)
        : initial)
    const ratio = medium === 'ink' ? 0.095 + 0.905 * pressure : 0.32 + 0.68 * pressure
    const scale = active.taper?.scale(distance) ?? 1
    const next = {
      ...point,
      p: pressure,
      r: Math.max(0.76, size * 0.5 * ratio * scale),
      load,
      initial: !last,
    }
    if (tip === 'stamp') stamp(active, next)
    else if (medium === 'mosaic') mosaic(active, next)
    else if (medium === 'spray') {
      active.sinceDrop += distance
      const drip = tip === 'drip' && (!last || active.sinceDrop >= size * 0.75)
      spray(active, next, !last, drip, scale)
      if (drip) active.sinceDrop = 0
    } else paintStroke(active, last, next)
    active.last = next
    if (tip === 'smudge' || tip === 'carve') return
    const usage = tip === 'stamp' ? 0.14 : (distance || size * 0.2) / (365 + size * 19)
    active.load = clamp(load - usage * (0.35 + 0.65 * load))
  }

  function begin(settings, point) {
    if (active) cancel()
    const { tip, seed = 1, mask, color, groutColor = '#ddd5c6', tileSize = 18 } = settings
    const soluble = settings.medium === 'ink' || settings.medium === 'gouache'
    if (soluble) moisture ??= new Float64Array(stride * Math.ceil(canvas.height / 4))
    const surface = openSurface(canvas, mask, moisture)
    active = {
      feel: defaultFeel,
      water: 0.45,
      particles: 0.6,
      grout: 0.18,
      ...settings,
      axes: settings.axes ?? nibAxes(settings),
      seed,
      surface,
      soluble,
      damp,
      ink: rgb(color),
      groutInk: rgb(groutColor),
      tileSize: Math.max(3, Math.round(tileSize)),
      placed: new Set(),
      random: randomSequence(seed),
      sinceDrop: 0,
      origin: point,
      previous: point,
      remainder: 0,
    }
    if (tip === 'stamp') active.plate = plate ?? readPlate(surface)
    dab(point, 0)
    surface.flush()
  }

  function move(point) {
    if (!active || active.tip === 'stamp') return
    const { medium, previous: a, size } = active
    const dist = Math.hypot(point.x - a.x, point.y - a.y)
    if (!dist) return
    const aerosol = medium === 'spray'
    const spacing = Math.min(
      active.taper?.step ?? Infinity,
      aerosol ? Math.max(1, size * 0.135) : Math.max(2, size * 0.45),
    )
    // Evenly space bursts of pigment along the path, including when the
    // browser coalesces a large number of pen events into a single move.
    const steps = aerosol ? Math.floor((dist + active.remainder) / spacing) : Math.ceil(dist / spacing)
    for (let i = 1; i <= steps; i++) {
      const t = aerosol ? (i * spacing - active.remainder) / dist : i / steps
      dab(
        {
          x: lerp(a.x, point.x, t),
          y: lerp(a.y, point.y, t),
          p: point.p == null ? null : lerp(a.p ?? point.p, point.p, t),
          time: lerp(a.time, point.time, t),
        },
        aerosol ? spacing : dist / steps,
      )
    }
    if (aerosol) active.remainder = (active.remainder + dist) % spacing
    active.previous = point
    active.surface.flush()
  }

  function end(onTile) {
    if (!active) return
    const { surface, load } = active
    const expires = active.soluble
      ? active.last.time + active.water * dryingTime * (active.tip === 'dry' ? 0.17 : 1)
      : 0
    surface.finish(onTile, false, expires)
    plate = active.plate
    active = null
    return load
  }

  function cancel() {
    active?.surface.finish(null, true)
    active = null
  }

  return { begin, move, end, cancel, dry: () => moisture?.fill(0) }
}
