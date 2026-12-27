import { clamp, lerp, grain, field } from './media-surface.js'

// A finger picks up real pigment across its pad and trails it over bare
// paper. Water in gouache reactivates some of the color underneath, too.
function pickup(stroke, a, b) {
  const { surface, medium, ink, water } = stroke
  let mass = 0,
    r = 0,
    g = 0,
    blue = 0
  for (let i = -3; i <= 3; ++i) {
    for (let j = -3; j <= 3; ++j) {
      if (i * i + j * j > 10) continue
      const sample = surface.sample(Math.floor(b.x + i * b.r * 0.27), Math.floor(b.y + j * b.r * 0.27))
      if (!sample) continue
      const a = sample[3] / 255
      mass += a
      r += a * sample[0]
      g += a * sample[1]
      blue += a * sample[2]
    }
  }
  const sampled = mass ? [r / mass, g / mass, blue / mass] : ink
  const rate = a ? 1 - Math.exp(-Math.hypot(b.x - a.x, b.y - a.y) / (0.74 * b.r)) : 1
  if (medium === 'gouache') {
    const fresh = stroke.damp(b.x, b.y, b.time) || 0
    const t = (0.58 * water + 0.32 * fresh) * clamp(mass / 28)
    b.color = ink.map((v, i) => lerp(a?.color[i] ?? v, lerp(v, sampled[i], t), rate))
  } else {
    b.mass = lerp(a?.mass ?? 0, mass / 37, rate)
    b.color = mass ? sampled.map((v, i) => (a?.mass ? lerp(a.color[i], v, rate) : v)) : (a?.color ?? ink)
  }
}

export function paintStroke(stroke, a, b) {
  const { surface, medium, tip, ink, seed, water, size } = stroke
  const { width, height, deposit } = surface
  const textureStrength = stroke.feel.texture
  const smudge = tip === 'smudge'
  const knife = tip === 'knife',
    flat = tip === 'flat'
  const roller = tip === 'roller',
    carve = tip === 'carve'
  const dry = tip === 'dry',
    fine = tip === 'fine'
  if (smudge || medium === 'gouache') pickup(stroke, a, b)
  a ??= b
  const dx = b.x - a.x,
    dy = b.y - a.y
  // The plate roller stays square to the page. The broad brushes and the
  // palette knife hold their slanted edge even while turning a corner.
  const aspect = knife ? 0.26 : flat ? 0.43 : roller ? 0.62 : tip === 'charcoal' ? 0.54 : 1
  const tilt = aspect !== 1 && !roller
  const u = tilt ? 0.8 * dy - 0.6 * dx : dx
  const v = (tilt ? 0.8 * dx + 0.6 * dy : dy) / aspect
  const length2 = u * u + v * v
  const inv = length2 ? 1 / Math.sqrt(length2) : 0
  // Project onto the swept shape in the metric of its cross section.
  // Projecting a square roller as a circle leaves stair steps at an angle.
  const ax = knife || roller ? Math.sign(u) : flat ? Math.cbrt(u) : u
  const ay = knife || roller ? Math.sign(v) : flat ? Math.cbrt(v) : v
  const projection = u * ax + v * ay
  const saturation = dry ? 0.17 : fine ? 0.35 : 1
  const reach = medium === 'ink' ? 1.1 + 0.8 * saturation : 1.25
  const margin = Math.max(a.r, b.r) * reach + 1
  const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - margin))
  const x1 = Math.min(width, Math.ceil(Math.max(a.x, b.x) + margin))
  const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - margin))
  const y1 = Math.min(height, Math.ceil(Math.max(a.y, b.y) + margin))
  const tone = [0, 0, 0]
  for (let y = y0; y < y1; y++) {
    const py = y + 0.5 - a.y
    for (let x = x0; x < x1; x++) {
      const px = x + 0.5 - a.x
      const h = tilt ? 0.8 * py - 0.6 * px : px
      const k = (tilt ? 0.8 * px + 0.6 * py : py) / aspect
      const t = projection ? clamp((h * ax + k * ay) / projection) : 1
      // The preceding segment already rendered the trailing cap, except
      // on the first move when we learn the direction of the bristles.
      if (!t && !a.initial) continue
      const r = lerp(a.r, b.r, t)
      const du = (h - t * u) / r,
        dv = (k - t * v) / r
      const d =
        roller || knife
          ? Math.max(Math.abs(du), Math.abs(dv))
          : flat
            ? Math.sqrt(Math.sqrt(du ** 4 + dv ** 4))
            : Math.sqrt(du * du + dv * dv)
      if (d > reach) continue
      // On the first movement replace the provisional bristle direction
      // of the initial dot with the real tangent at the heel of the stroke.
      const score = (inv ? 2 : 1.99) - d
      const across = inv ? (du * v - dv * u) * inv : du
      const pressure = lerp(a.p, b.p, t)
      const load = lerp(a.load, b.load, t)
      const speckle = textureStrength * grain(x + 8192 * y)
      const tooth = textureStrength * field(3 * x, 3 * y)
      const hair = textureStrength * grain(seed + Math.floor(across * size * 0.46 + tooth * 0.3))
      const contact = clamp((1 - d) * r + 0.5)
      if (medium === 'ink') {
        // Dense sumi in the core, separated hairs and a feathery capillary
        // front on absorbent paper. Less moisture leaves skips in the stroke.
        const flow = field(x + (seed & 511), y + ((seed >> 9) & 511))
        const wet = clamp(water + 0.42 * stroke.damp(x, y, b.time)) * saturation
        const edge = d - 0.04 * hair - 0.03 * speckle - wet * (0.19 * flow + 0.12 * tooth)
        const core = clamp((1 - edge) * r + 0.5)
        const halo = wet * clamp(1 - (edge - 0.81) / (0.21 + 0.38 * wet))
        const streaks = hair * 0.95 + tooth * 0.37 + speckle * 0.39 - 0.32
        const split = dry ? 1.4 : (1 - wet) * 0.47
        const texture = clamp(0.98 + split * streaks + 0.1 * flow - 0.15 * across)
        const body = core * texture * (1 - 0.34 * wet)
        const opacity = load * (body + 0.48 * halo * (1 - body)) * (0.76 + 0.31 * pressure)
        if (opacity > 0 || !t) deposit(x, y, ink, opacity, score, 0.91 + 0.08 * flow)
      } else if (medium === 'pastel') {
        if (smudge) {
          if (!contact) continue
          const strength = clamp((1 - d * d) * (0.47 + 0.49 * pressure) + speckle * 0.05)
          const mass = lerp(a.mass, b.mass, t)
          for (let c = 0; c < 3; c++) tone[c] = lerp(a.mass ? a.color[c] : b.color[c], b.color[c], t)
          deposit(x, y, tone, strength * mass, score, 1, 0, strength * 0.66)
        } else {
          const charcoal = tip === 'charcoal'
          const dust = clamp((1.12 - d) * 5)
          const rough = water * (speckle * 0.68 + tooth * 0.57 + hair * 0.25 - 0.32)
          const cover = clamp(0.48 + pressure * 0.49 + rough - (charcoal ? 0.19 : 0.04))
          const chalk = dust * load * cover * (charcoal ? 0.94 : 1)
          if (chalk > 0)
            deposit(
              x,
              y,
              ink,
              chalk,
              score,
              charcoal ? 0.38 + 0.16 * tooth : 0.96 + 0.12 * tooth,
              charcoal ? 3 : 7,
            )
        }
      } else if (medium === 'print') {
        const wood = textureStrength * field(x, y * 6)
        if (carve) {
          const cut = clamp((1 - d) * r + 0.5 + wood * 0.75 + speckle * 0.38)
          if (cut) deposit(x, y, ink, 0, score, 1, 0, cut)
        } else if (contact) {
          const coverage = clamp(1.1 + water * (0.39 * wood + 0.46 * speckle - 0.26))
          deposit(x, y, ink, contact * coverage * load, score, 1 + water * wood * 0.17)
        }
      } else if (contact) {
        if (medium === 'gouache') {
          for (let c = 0; c < 3; c++) tone[c] = lerp(a.color[c], b.color[c], t)
          const chalk = 0.09 * tooth + 0.036 * speckle + 0.06 * hair
          const glaze = clamp(load * (1.14 - 0.75 * water + chalk))
          deposit(x, y, tone, contact * glaze, score, 0.96 + chalk * 0.4, 7, contact * water * 0.14)
        } else {
          const weave = Math.sin(1.37 * x + 0.23 * tooth) * Math.cos(1.57 * y + 0.12 * tooth)
          const thread = water * (textureStrength * weave * 0.115 + tooth * 0.065)
          const ridge = knife ? (d > 0.91 ? (du + dv < 0 ? 0.2 : -0.16) : 0) : hair * 0.075
          const opacity = contact * clamp(load * (1.3 + 0.14 * hair))
          deposit(x, y, ink, opacity, score, 1 + thread + ridge, Math.max(0, thread + ridge) * 55)
        }
      }
    }
  }
}
