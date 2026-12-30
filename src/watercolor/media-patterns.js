import { clamp, grain, field, lerp } from './media-surface.js'

// Keep only the raised parts of the plate. A print can be re-inked in a
// different color, and previous impressions must never become part of it.
export function readPlate({ ctx, width, height }) {
  const { data } = ctx.getImageData(0, 0, width, height)
  let left = width,
    right = -1,
    top = height,
    bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!data[(y * width + x) * 4 + 3]) continue
      left = Math.min(x, left)
      top = Math.min(y, top)
      right = Math.max(x, right)
      bottom = y
    }
  }
  if (right < left) return null
  const w = right - left + 1,
    h = bottom - top + 1
  const relief = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) relief[y * w + x] = data[4 * ((y + top) * width + right - x) + 3]
  }
  return { relief, w, h }
}

export function stamp({ plate, ink, surface, seed, load, water, feel }, point) {
  if (!plate) return
  const { w, h, relief } = plate
  const left = Math.round(point.x - w / 2),
    top = Math.round(point.y - h / 2)
  for (let y = Math.max(0, -top); y < Math.min(h, surface.height - top); y++) {
    for (let x = Math.max(0, -left); x < Math.min(w, surface.width - left); x++) {
      const i = y * w + x
      if (!relief[i]) continue
      const gap = water * feel.texture * (0.53 * grain(seed + i) + 0.34 * field(x, 3 * y) - 0.26)
      const coverage = load * (0.42 + 0.58 * point.p) * clamp(1.08 + gap)
      surface.deposit(x + left, y + top, ink, (coverage * relief[i]) / 255)
    }
  }
}

function inside(stencil, x, y) {
  if (stencil === 'circle') return x * x + y * y <= 1
  if (stencil === 'heart') {
    const u = 1.14 * x,
      v = -1.18 * y + 0.12
    return (u * u + v * v - 1) ** 3 <= u * u * v ** 3
  }
  if (stencil === 'star') {
    const a = Math.atan2(x, -y)
    const theta = Math.abs(a - Math.round((a * 5) / (2 * Math.PI)) * ((2 * Math.PI) / 5))
    return Math.sqrt(x * x + y * y) * (Math.cos(theta) + 2.5 * Math.sin(theta)) <= 1
  }
  return true
}

// A stencil stays where the can first went down. Both overspray and rivulets
// are clipped at the same edge, independent of subsequent nozzle movement.
export function spray(stroke, b, first, drip, scale = 1) {
  const { surface, size, water, ink, particles, random, origin, stencil } = stroke
  const { width, height, deposit } = surface
  const masked = stencil && stencil !== 'none'
  const radius = Math.max(0.5, size * scale * (masked ? 1.05 + water * 0.5 : 0.3 + 0.78 * water))
  const density = (0.043 + 0.59 * particles) * (0.21 + 0.79 * b.p) * (masked ? 2.5 : 1)
  const count = Math.max(4, Math.round(Math.min(22000, radius * radius * density) * (first ? 1 : 0.44)))
  const variation = (1.48 - 0.63 * water) * stroke.feel.texture
  function drop(cx, cy, r, amount, shine = 0) {
    const x0 = Math.max(0, Math.floor(cx - r)),
      x1 = Math.min(width, Math.ceil(cx + r))
    const y0 = Math.max(0, Math.floor(cy - r)),
      y1 = Math.min(height, Math.ceil(cy + r))
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy)
        if (d > r + 0.5) continue
        if (masked && !inside(stencil, (x + 0.5 - origin.x) / size, (y + 0.5 - origin.y) / size))
          continue
        deposit(x, y, ink, amount * clamp(r + 0.5 - d), 0, 1, shine)
      }
    }
  }
  for (let i = 0; i < count; i++) {
    const angle = random() * 2 * Math.PI
    const distance = radius * random() ** (masked ? 0.65 : 0.93)
    const x = b.x + Math.cos(angle) * distance,
      y = b.y + Math.sin(angle) * distance
    const r = 0.32 + random() ** 4 * variation
    const amount = b.load * (0.84 - 0.48 * water) * (1 - (distance / radius) ** (masked ? 6 : 2))
    drop(x, y, r, amount)
  }
  if (!drip) return
  const length = size * scale * (0.48 + random() * 0.94) * (0.42 + 0.58 * b.p) * b.load
  const cx = b.x + (random() - 0.5) * size * scale * 0.22
  const r = Math.max(0.8, size * scale * (0.017 + 0.021 * random()))
  const bend = grain(stroke.seed + Math.floor(b.x)) * r * 1.6
  for (let i = 0; i < length; i++) {
    const offset = bend * Math.sin((1.7 * i) / length)
    drop(cx + offset, b.y + i, r * (1.2 - (0.58 * i) / length), 0.56 * b.load)
  }
  const end = cx + bend * Math.sin(1.7)
  drop(end, b.y + length, r * 1.5, 0.94 * b.load)
  drop(end - r * 0.54, b.y + length - r * 0.48, r * 0.47, 0.7 * b.load, 105)
}

// A brush lays whole tesserae, including their joints. Their random facets
// and shape are tied to grid coordinates so strokes meet without seams.
export function mosaic(stroke, b) {
  const { surface, tip, grout, groutInk, tileSize: n, ink, placed, water } = stroke
  const { width, height, deposit } = surface
  const glass = tip === 'glass',
    stone = tip === 'stone'
  const radius = Math.max(n * 0.72, b.r)
  const x0 = Math.max(0, Math.floor((b.x - radius) / n) * n)
  const y0 = Math.max(0, Math.floor((b.y - radius) / n) * n)
  const tint = [0, 0, 0]
  for (let y = y0; y < Math.min(height, b.y + radius); y += n) {
    for (let x = x0; x < Math.min(width, b.x + radius); x += n) {
      const id = y * width + x
      if (placed.has(id) || Math.hypot(x + n * 0.5 - b.x, y + n * 0.5 - b.y) > radius) continue
      placed.add(id)
      const variant = grain(id + 31)
      const lightness = 1 + 0.44 * water * variant
      const facet = grain(id + 107)
      for (let py = y; py < Math.min(height, y + n); py++) {
        for (let px = x; px < Math.min(width, x + n); px++) {
          const u = ((px - x + 0.5) * 2) / n - 1
          const v = ((py - y + 0.5) * 2) / n - 1
          const dust = stroke.feel.texture * grain(px + py * 8192)
          const stoneField = stone ? field(px * 5, py * 5) : 0
          const corner = Math.abs(u) + Math.abs(v)
          const gap = grout * 0.39
          const cut = stone ? 0.37 + 0.14 * facet : glass ? 0.18 + 0.13 * facet : 0.21
          const contour = Math.max(Math.abs(u), Math.abs(v), (corner + cut) / 2)
          const bevel = 1 - gap - contour + (stone ? 0.113 * stoneField + 0.04 * dust : 0)
          const face = clamp(bevel * n * 0.65 + 0.5)
          const ridge = clamp(1 - bevel * 5)
          const gleam = (u + v < 0 ? 1 : -1) * ridge
          let shade = lightness,
            glow = 0
          if (glass) {
            const slice = u * 0.79 + v * (0.46 + 0.22 * facet) + variant * 0.42
            shade += gleam * 0.25 + (slice < -0.3 ? -0.17 : 0.07) + 0.05 * dust
            glow = (slice > 0.28 && slice < 0.58 ? 64 : 8) + Math.max(0, gleam) * 94
          } else if (stone) {
            const vein = clamp(1 - Math.abs(stoneField + 0.28 * variant) * 8)
            shade += 0.16 * dust + 0.23 * stoneField + 0.26 * gleam
            glow = vein * 31 + 12
          } else {
            const reflection = clamp(1 - ((u + 0.41) ** 2 + (v + 0.45) ** 2) * 14)
            shade += 0.13 * gleam - 0.085 * (u * u + v * v) + dust * 0.022
            glow = reflection * 77 + Math.max(0, gleam) * 35
          }
          for (let c = 0; c < 3; c++) {
            tint[c] = lerp(groutInk[c] * (0.957 + 0.039 * dust), ink[c] * shade + glow, face)
          }
          deposit(px, py, tint, b.load)
        }
      }
    }
  }
}
