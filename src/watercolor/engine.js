import { washFlow } from '../effects/tiles.js'
import { defaultFeel, speedPressure } from './feel.js'
import { mixPigments } from './pigment.js'
import { nibAxes } from './nib.js'

const side = 64
const dryingTime = 18000
const clamp = (x) => Math.min(1, Math.max(0, x))
const mix = (a, b, t) => a + (b - a) * t

// The tooth of the paper stays in place as a brush moves over it. The coarser
// field is shared with Hydraw's watercolor fills and wraps every 512 pixels.
function noise(n) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return n / 2147483648
}

let pool
function pigmentField(x, y) {
  pool ??= new Float32Array(512 * 512)
  const index = (x & 511) + (y & 511) * 512
  if (!pool[index]) pool[index] = washFlow(x, y) * 0.18
  return pool[index]
}

function brush({
  tip,
  size,
  color,
  load,
  water,
  seed,
  mask,
  feel = defaultFeel,
  brushAngle,
  axes,
  taper,
}) {
  const dry = tip === 'dry'
  const rinse = tip === 'water'
  const tissue = tip === 'tissue'
  const pigment = color
    .slice(1)
    .match(/../g)
    .map((s) => parseInt(s, 16))
  return {
    size,
    seed,
    load,
    pigment,
    feel,
    taper,
    mask,
    rinse,
    tissue,
    dry,
    fine: tip === 'fine',
    axes: axes ?? nibAxes({ medium: 'watercolor', tip, brushAngle }),
    water: tissue ? 0 : dry ? water * 0.22 : rinse ? 0.6 + water * 0.4 : water,
    carried: pigment,
    density: 0,
  }
}

// A stroke is a swept nib. Save the paper underneath each touched tile once
// and glaze it once per pixel, regardless of event frequency or time spent
// paused on a spot. New strokes can pick up pigment until the paper dries.
export function createWash(canvas) {
  const { width, height } = canvas
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const cols = Math.ceil(width / side)
  const tiles = new Map()
  const moisture = new Map()
  let current, last, start

  function tileAt(x, y) {
    const col = Math.floor(x / side),
      row = Math.floor(y / side)
    const key = row * cols + col
    let tile = tiles.get(key)
    if (!tile) {
      const left = col * side,
        top = row * side
      const image = ctx.getImageData(left, top, side, side)
      tile = {
        key,
        left,
        top,
        image,
        before: image.data.slice(),
        depth: new Float32Array(side * side),
        wet: moisture.get(key),
        film: new Uint8Array((side * side) / 4),
      }
      tiles.set(key, tile)
    }
    return tile
  }

  // Sample the original paint across the footprint. A little of the sampled
  // color travels with the brush beyond the boundary of a wet patch.
  function pickup(b, amount) {
    const { pigment, rinse, water } = current
    if (current.tissue || !water) return
    let r = 0,
      g = 0,
      blue = 0,
      mass = 0
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 2; j++) {
        if (i * i + j * j > 5) continue
        const x = Math.floor(b.x + b.r * i * 0.4),
          y = Math.floor(b.y + b.r * j * 0.4)
        if (x < 0 || y < 0 || x >= width || y >= height) continue
        if (current.mask?.(x, y)) continue
        const { left, top, before, wet } = tileAt(x, y)
        const m = x - left + side * (y - top)
        const w = wet
          ? clamp((wet[((y - top) >> 1) * (side / 2) + ((x - left) >> 1)] - b.time) / dryingTime)
          : 0
        const a = (before[4 * m + 3] / 255) * (rinse ? 0.55 + 0.45 * w : w)
        r += before[4 * m] * a
        g += before[4 * m + 1] * a
        blue += before[4 * m + 2] * a
        mass += a
      }
    }
    const sample = mass ? [r / mass, g / mass, blue / mass] : pigment
    // Refresh the load from the bristles between wet areas. Clear water
    // carries only already deposited pigment, never the palette color.
    if (rinse) {
      if (mass) current.carried = mixPigments(current.carried, sample, current.density ? amount : 1)
      current.density = mix(current.density, mass / 21, amount)
    } else {
      const tone = mixPigments(pigment, sample, Math.min(0.78, (water * mass) / 10))
      current.carried = mixPigments(current.carried, tone, amount)
    }
  }

  function sweep(tile, a, b, x0, y0, x1, y1) {
    const { before, image, depth, left, top, wet, film } = tile
    const { axes, seed, size, water, dry, tissue, rinse, fine } = current
    const { aspect, ux, uy, vx, vy } = axes
    const dx = b.x - a.x,
      dy = b.y - a.y
    // Measure distances in the current nib's coordinate system.
    const u = dx * ux + dy * uy
    const v = (dx * vx + dy * vy) / aspect
    const length2 = u * u + v * v
    const invLength = length2 ? 1 / Math.sqrt(length2) : 0
    const startSpeed = a.speed * current.feel.speed
    const endSpeed = b.speed * current.feel.speed
    const grainWeight = current.feel.texture * (dry ? 1 : 0.025 + 0.44 * (1 - water))
    const data = image.data
    let touched = false
    for (let y = y0; y < y1; ++y) {
      const py = y + 0.5 - a.y
      for (let x = x0; x < x1; ++x) {
        const px = x + 0.5 - a.x
        const h = px * ux + py * uy
        const k = (px * vx + py * vy) / aspect
        const t = length2 ? clamp((h * u + k * v) / length2) : 1
        const r = mix(a.r, b.r, t)
        const du = (h - t * u) / r,
          dv = (k - t * v) / r
        const d2 = du * du + dv * dv
        const i = (y - top) * side + x - left
        // Compare at the precision of the stored depth. This skips the
        // trailing half of the dab even when there are many pen samples.
        const strength = Math.fround(2.25 - d2)
        if (depth[i] >= strength) continue
        const allowed = 1 - (current.mask?.(x, y) ?? 0)
        if (!allowed) continue
        depth[i] = strength
        const f = ((y - top) >> 1) * (side / 2) + ((x - left) >> 1)
        const damp = wet ? clamp((wet[f] - b.time) / dryingTime) : 0
        const grain = noise(x + y * 8192)
        const pooling = pigmentField(x + (seed & 511), y + ((seed >> 9) & 511))
        const tooth = pigmentField(3 * x, 3 * y)
        const bleed = water * (0.035 + 0.2 * damp)
        const fringe = (0.6 * pooling + 0.4 * tooth) * (0.035 + 0.09 * water + bleed) + grain * 0.016
        const d = Math.sqrt(d2) - fringe - bleed
        const soft = Math.min(0.46, 0.035 + 0.07 * water + 0.16 * damp + 0.65 / r)
        const contact = allowed * clamp((1 + soft * 0.5 - d) / soft)
        if (!contact) continue
        const j = i * 4
        const alpha = before[j + 3] / 255
        // The water front extends past the pigment. Commit moisture only on
        // release so this stroke cannot start soaking itself as it progresses.
        film[f] = Math.max(film[f], Math.round(255 * contact))
        if (!alpha && (tissue || (rinse && !a.density && !b.density))) continue
        const edge = clamp(1 - Math.abs(0.91 - d) / (0.075 + 0.06 * water))
        let lift = 0,
          paint = 0
        if (tissue) {
          lift = contact * clamp(0.76 + 0.26 * damp + 0.15 * grain - 0.12 * pooling)
        } else if (rinse) {
          lift = contact * water * (0.44 + 0.46 * damp) * (1 - 0.55 * edge)
          paint = contact * mix(a.density, b.density, t) * (0.34 + 0.64 * edge)
        } else {
          const across = invLength ? (du * v - dv * u) * invLength : du
          const hair = noise(seed + Math.floor(across * size * 0.46 + grain * 0.21 + pooling * 0.25))
          const speed = mix(startSpeed, endSpeed, t)
          const load = mix(a.load, b.load, t)
          const broken = grainWeight * (hair * 0.55 + grain * 0.27 - 0.14 * Math.min(2, speed))
          const texture = 1 + pooling * 0.26 + tooth * 0.115 + grain * 0.035 + broken * (dry ? 1.9 : 1)
          const density = load * (1 - 0.49 * water) * (fine ? 1.08 : 1)
          paint = contact * clamp(density * texture + density * edge * water * 0.5)
        }

        const under = alpha * (1 - lift) * (1 - paint)
        const out = paint + under
        if (out) {
          for (let channel = 0; channel < 3; channel++) {
            const color =
              rinse && !a.density ? b.color[channel] : mix(a.color[channel], b.color[channel], t)
            data[j + channel] = (before[j + channel] * under + color * paint) / out
          }
        }
        data[j + 3] = out * 255
        touched = true
      }
    }
    if (touched) {
      ctx.putImageData(image, left, top, x0 - left, y0 - top, x1 - x0, y1 - y0)
    }
  }

  function segment(point, dist) {
    const { size, water, tissue, rinse, fine } = current
    const speed = dist ? mix(last.speed, dist / Math.max(1, point.time - last.time), 0.48) : 0
    const pressure =
      point.p ??
      (last
        ? mix(last.p, speedPressure(0.29 + 0.71 / (1 + speed * 0.8), 0.66, current.feel.speed), 0.42)
        : 0.66)
    const weight = rinse || tissue ? 1 : fine ? 0.1 + 0.9 * pressure : 0.24 + 0.76 * pressure
    const radius = Math.max(0.7, size * 0.5 * weight * (current.taper?.scale(dist) ?? 1))
    const b = { ...point, p: pressure, speed, r: radius, load: current.load }
    if (!rinse && !tissue) {
      const distance = dist || radius * 0.45
      current.load = Math.max(
        0,
        current.load -
          (distance * (0.35 + 0.65 * current.load)) / ((165 + size * 15) * (1 + 0.85 * water)),
      )
      if (dist) b.load = current.load
    }
    pickup(b, last ? 1 - Math.exp(-dist / (radius * 0.8)) : 1)
    b.color = current.carried
    b.density = current.density
    const a = last || b
    last = b
    const margin = Math.max(a.r, b.r) * 1.5
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - margin))
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - margin))
    const x1 = Math.min(width, Math.ceil(Math.max(a.x, b.x) + margin))
    const y1 = Math.min(height, Math.ceil(Math.max(a.y, b.y) + margin))
    for (let y = y0; y < y1; y += side - (y % side)) {
      for (let x = x0; x < x1; x += side - (x % side)) {
        const tile = tileAt(x, y)
        sweep(tile, a, b, x, y, Math.min(tile.left + side, x1), Math.min(tile.top + side, y1))
      }
    }
  }

  function begin(settings, point) {
    if (current) cancel()
    current = brush(settings)
    start ??= point.time
    last = null
    segment({ ...point, time: Math.max(0, point.time - start) }, 0)
  }

  function move(point) {
    if (!current) return
    const a = last
    const dist = Math.hypot(point.x - a.x, point.y - a.y)
    if (!dist) return
    const count = Math.ceil(
      dist / Math.min(current.taper?.step ?? Infinity, Math.max(8, current.size * 0.45)),
    )
    for (let i = 1; i <= count; i++) {
      const t = i / count
      segment(
        {
          x: mix(a.x, point.x, t),
          y: mix(a.y, point.y, t),
          p: point.p == null ? null : mix(a.p, point.p, t),
          time: mix(a.time, Math.max(0, point.time - start), t),
        },
        dist / count,
      )
    }
  }

  function end(onTile) {
    if (!current) return
    for (const { key, film, wet, left, top } of tiles.values()) {
      if (!film.some(Boolean)) continue
      onTile?.(left, top)
      if (!wet && !current.water) continue
      const expires = wet ?? new Float32Array(film.length)
      for (let i = 0; i < film.length; i++) {
        if (!film[i]) continue
        const t = film[i] / 255
        expires[i] = current.tissue
          ? 0
          : Math.max(expires[i], last.time + t * current.water * dryingTime)
      }
      moisture.set(key, expires)
    }
    const load = current.load
    tiles.clear()
    current = null
    return load
  }

  function cancel() {
    for (const { image, before, left, top } of tiles.values()) {
      image.data.set(before)
      ctx.putImageData(image, left, top)
    }
    tiles.clear()
    current = null
  }

  return {
    begin,
    move,
    end,
    cancel,
    dry: () => moisture.clear(),
  }
}
