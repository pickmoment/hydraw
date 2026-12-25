import { media } from './materials.js'

// All media share a periodic noise field. Sampling in document units keeps
// the grain fixed when zooming, replaying a drawing or exporting at 3×.
// Power of two so both field interpolation and brush sampling wrap exactly.
const N = 512,
  tau = 2 * Math.PI
const noise = new Float32Array(N * N)
let seed = 1819
function next() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
for (let i = 0; i < noise.length; i++) noise[i] = next() * 2 - 1
const index = (x, y) => (x & (N - 1)) + (y & (N - 1)) * N
const smooth = (t) => t * t * (3 - 2 * t)
const mix = (a, b, t) => a + (b - a) * t

function field(x, y, w, h = w) {
  const u = x / w,
    v = y / h,
    a = Math.floor(u),
    b = Math.floor(v)
  const dx = smooth(u - a),
    dy = smooth(v - b)
  const xn = (a + 1) & (N / w - 1),
    yn = (b + 1) & (N / h - 1)
  const x0 = a & (N / w - 1),
    y0 = b & (N / h - 1)
  return mix(
    mix(noise[index(x0, y0)], noise[index(xn, y0)], dx),
    mix(noise[index(x0, yn)], noise[index(xn, yn)], dx),
    dy,
  )
}

// The two coordinates of the flow are sampled independently. Nearby points
// on either side of a narrow shape move together, even around a corner.
export function washFlow(x, y) {
  return 5 * field(x, y, 32) + 1.8 * field(x, y, 8) + 0.48 * field(x, y, 2)
}

function hatchLine(x, y, character) {
  const t = x + y + 1.6 * field(x, y, 32) + 0.65 * field(x, y, 8)
  const distance = Math.abs(t - 12.8 * Math.round(t / 12.8))
  const pressure = field(x, t, 32, 4)
  const width = 0.9 + 1.55 * character + 0.52 * pressure + 0.26 * noise[index(x, y)]
  return Math.max(0, Math.min(1, width - distance))
}

// Black alpha is the paper left untouched. Removing it from the whole coat
// also exposes previous colors through the gaps in gradients and textures.
export function paperGap(kind, x, y, character) {
  if (kind === 'wetwash') {
    const dry = field(x, y, 16) + 0.5 * field(x, y, 4) + 0.24 * noise[index(x, y)]
    const gaps = smooth(Math.max(0, Math.min(1, (dry - 1 + 0.72 * character) * 4)))
    return Math.min(1, 0.21 + 0.17 * field(x, y, 64) + gaps)
  }
  const gap = 1 - hatchLine(x, y, character)
  return kind === 'crosshatch' ? gap * (1 - hatchLine(x, -y + 63, character)) : gap
}

function relief(kind, x, y, r) {
  switch (kind) {
    case 'drawing':
      return 0.45 * r + 0.3 * field(x, y, 2) + 0.12 * field(x, y, 8)
    case 'coldpress':
      return field(x, y, 4) + 0.6 * field(x, y, 8) + 0.5 * field(x, y, 2) + 0.25 * r
    case 'canvas': {
      const u = (tau * (x + 0.28 * field(x, y, 8))) / 5.12,
        v = (tau * (y + 0.3 * field(x, y, 8))) / 5.12
      return 0.6 * (Math.cos(u) + Math.cos(v)) + 0.55 * Math.cos(u / 2) * Math.cos(v / 2) + 0.22 * r
    }
    case 'kraft':
      return 0.6 * r + 0.45 * field(x, y, 4, 2) + 0.18 * field(x, y, 16)
    case 'hanji':
      return 0.35 * r + 0.25 * field(x, y, 16) + 0.4 * field(x, y, 8, 2)
    case 'wood': {
      const line = y + 7 * field(x, y, 64) + 2 * field(x, y, 32, 16)
      return (
        0.4 * Math.sin((tau * line) / 16) +
        0.5 * field(x, line, 32, 2) +
        0.35 * field(x, line, 64, 8) +
        0.13 * r
      )
    }
  }
}

function fibers(ctx, kind) {
  seed = 5761
  const long = kind === 'hanji'
  for (let i = 0; i < (long ? 2480 : 1560); i++) {
    const x = next() * N,
      y = next() * N,
      a = next() * Math.PI,
      l = 2 + next() * (long ? 26 : 7)
    const dx = l * Math.cos(a),
      dy = l * Math.sin(a)
    ctx.strokeStyle = next() > 0.45 ? '#fffdf2' : '#462c19'
    ctx.globalAlpha = 0.09 + next() * 0.34
    ctx.lineWidth = 0.3 + next() * 0.85
    ctx.beginPath()
    for (const u of [x, x + (x < N / 2 ? N : -N)])
      for (const v of [y, y + (y < N / 2 ? N : -N)]) {
        ctx.moveTo(u, v)
        ctx.quadraticCurveTo(u + dx * 0.55 - dy * 0.18, v + dy * 0.55 + dx * 0.18, u + dx, v + dy)
      }
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

// Signed values add light or dark pigment. The stroke coordinates wrap
// around the tile, including the diagonal hatching and curved oil ridges.
function pigment(kind, x, y, r, character) {
  const wash = field(x, y, 32) + 0.45 * field(x, y, 16) + 0.32 * field(x, y, 128)
  switch (kind) {
    case 'watercolor':
      return (
        0.22 +
        wash * 0.32 +
        field(x, y, 8) * 0.085 +
        r * 0.07 -
        Math.max(0, 1 - Math.abs(wash - 0.23) * 12) * 0.42 * character
      )
    case 'pencil': {
      const t = x + y + 1.2 * field(x, y, 16) + 5 * field(x, y, 64)
      return 0.16 + field(t, y, 1, 32) * 0.45 + field(x - y, x, 2, 16) * 0.48 * character + r * 0.18
    }
    case 'crayon': {
      const wax = field(x, y, 2) * 0.6 + r * 0.5 + field(x, y - x, 32, 4) * 0.3
      return wax > 0.68 - 0.6 * character ? 0.4 + wax * 0.6 : 0.18 * wax - 0.04
    }
    case 'oil': {
      const t = y - x + 10 * field(x, y, 32) + 4 * field(x, y, 16) + 18 * field(x, y, 128)
      const ridge = field(x, t, 32, 2) - field(x, t + 1, 32, 2)
      return ridge * character * 1.04 + 0.18 * field(x, t, 16, 4) + 0.12 * wash + r * 0.045
    }
    case 'pastel':
      return (
        0.3 +
        0.18 * wash +
        0.16 * field(x, y, 4) +
        0.44 * character * r +
        (r > 1 - 0.34 * character ? 0.25 : 0)
      )
    case 'marker': {
      const t = y + x + 1.6 * field(x, y, 32) + 4 * field(x, y, 128)
      const band = Math.cos((tau * t) / 16)
      return (
        0.13 +
        0.07 * field(x, t, 64, 8) +
        0.04 * field(x, t, 32, 1) -
        0.68 * character * smooth(Math.max(0, band))
      )
    }
    case 'ink': {
      const flow = y - x + 9 * field(x, y, 64)
      const pool = wash + 0.42 * field(x, flow, 64, 8)
      const tide = Math.max(0, 1 - Math.abs(pool + 0.14) * 9)
      return -0.28 + 0.34 * pool + 0.09 * field(x, flow, 32, 1) - 0.56 * character * tide + 0.05 * r
    }
    case 'charcoal': {
      const drag = field(x, y - x, 32, 2) + 0.45 * field(x, y - x, 64, 8)
      const dust = r * (0.12 + character * 0.8) + 0.5 * field(x, y, 2) + drag * 0.3
      return dust > 0.48 ? 0.84 * dust : -0.35 + dust * 0.52 + 0.12 * wash
    }
    case 'airbrush': {
      const mist = field(x, y, 64) + field(x, y, 128) * 0.68
      const density = (0.07 + 0.4 * character) * (1 + 0.48 * mist)
      return 0.19 * mist + (Math.abs(r) > 1 - density ? r * 0.54 : 0)
    }
    case 'gouache': {
      const t = y - x + 7 * field(x, y, 64)
      const bristles = field(x, t, 64, 1)
      const strokes = field(x, t, 64, 16) + bristles * 0.13
      return 0.17 + 0.07 * r + character * (Math.round(strokes * 2) * 0.31 + bristles * 0.18)
    }
  }
}

const tiles = new Map()
function makeTile(key, sample, finish, mask = false) {
  if (tiles.has(key)) {
    const tile = tiles.get(key)
    tiles.delete(key)
    tiles.set(key, tile)
    return tile
  }
  const c = document.createElement('canvas')
  c.width = c.height = N
  const ctx = c.getContext('2d')
  if (sample) {
    const pixels = ctx.createImageData(N, N)
    const data = pixels.data
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = index(x, y),
          value = sample(x, y, noise[i])
        if (!mask) {
          data[i * 4] = value > 0 ? 255 : 38
          data[i * 4 + 1] = value > 0 ? 253 : 28
          data[i * 4 + 2] = value > 0 ? 247 : 39
        }
        data[i * 4 + 3] = 255 * Math.abs(value)
      }
    ctx.putImageData(pixels, 0, 0)
  }
  finish?.(ctx)
  if (tiles.size >= 32) tiles.delete(tiles.keys().next().value)
  tiles.set(key, c)
  return c
}

export function mediumTile(kind, character = 0.5) {
  if (media[kind]?.paperGaps)
    return makeTile(kind + ':' + character, (x, y) => paperGap(kind, x, y, character), null, true)
  return makeTile(kind + ':' + character, (x, y, r) => pigment(kind, x, y, r, character))
}

// Wrap the marks at both seams. A low-frequency field directs neighboring
// brushstrokes, while the dabs pick up contrasting warm and cool pigments.
function dabs(ctx, round) {
  seed = 85917
  const palette = ['#fff7bf', '#403683', '#ff916c', '#6cffe3', '#266598', '#fffcee']
  for (let i = 0; i < (round ? 13300 : 5300); i++) {
    const x = next() * N,
      y = next() * N
    const width = 1 + next() * 1.9
    const length = round ? width : 3.5 + 9 * next()
    const angle = 1.65 * field(x, y, 64) - 0.56 + next() * 0.6
    ctx.fillStyle = palette[Math.floor(next() * palette.length)]
    ctx.globalAlpha = (round ? 0.48 : 0.27) + next() * 0.37
    ctx.beginPath()
    for (const u of [x, x + (x < N / 2 ? N : -N)])
      for (const v of [y, y + (y < N / 2 ? N : -N)]) {
        if (u < -length || v < -length || u > N + length || v > N + length) continue
        ctx.moveTo(u, v)
        ctx.ellipse(u, v, length, width, angle, 0, tau)
      }
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

function mosaic(ctx) {
  const step = 16
  const vertex = (x, y) => [x + 5 * noise[index(x, y)], y + 5 * noise[index(x + 1, y)]]
  const glass = ['#d0ffff', '#21365b', '#fff9c6', '#e16952', '#53346e', '#fff']
  ctx.strokeStyle = '#fff1da'
  ctx.lineWidth = 1.35
  for (let y = -step; y <= N; y += step)
    for (let x = -step; x <= N; x += step) {
      const value = noise[index(x + 2, y)]
      ctx.fillStyle = glass[Math.floor(((value + 1) * glass.length) / 2) % glass.length]
      ctx.globalAlpha = 0.2 + Math.abs(value) * 0.38
      ctx.beginPath()
      ctx.moveTo(...vertex(x, y))
      ctx.lineTo(...vertex(x + step, y))
      ctx.lineTo(...vertex(x + step, y + step))
      ctx.lineTo(...vertex(x, y + step))
      ctx.closePath()
      ctx.fill()
      ctx.globalAlpha = 0.76
      ctx.stroke()
    }
  ctx.globalAlpha = 1
}

function printTone(look, x, y, r) {
  switch (look) {
    case 'pop': {
      const dx = ((x + 4 * (Math.floor(y / 8) % 2)) % 8) - 3.5
      const dy = (y % 8) - 3.5
      return -Math.max(0, Math.min(0.95, 2.85 - Math.hypot(dx, dy)))
    }
    case 'pixel': {
      const u = x & ~7,
        v = y & ~7
      const band = Math.round(field(u, v, 32) * 2)
      const dither = (u ^ v) & 8 ? -1 : 1
      return (band + dither) * 0.17
    }
    case 'print': {
      const line = y + x + 5 * field(x, y, 32) + 1.2 * r
      return Math.sin((tau * line) / 8) > 0.46 + field(x, y, 16) * 0.53 ? -0.87 : 0.22 + r * 0.17
    }
    case 'storybook':
      return 0.08 + 0.29 * field(x, y, 16) + 0.2 * field(x + y, y, 2, 8) + 0.18 * r
    case 'urban': {
      // A drying wash leaves fine tide marks. Broken pen hatching follows
      // the darker pools, with a whole number of strokes across each seam.
      const grain = field(x, y, 2) + r
      const wash = field(x, y, 64) + 0.5 * field(x, y, 16) + 0.14 * field(x, y, 4)
      const tide = Math.max(0, 1 - Math.abs(wash - 0.28) * 13)
      const path = x + y + 2 * field(x, y, 32) + 0.35 * grain
      const hatch = Math.max(0, Math.cos((tau * path) / 8) - 0.64)
      return 0.19 + 0.26 * wash + 0.065 * grain - 0.24 * tide - hatch * Math.max(0, -wash - 0.2)
    }
    case 'wash': {
      const mist = field(x, y, 128, 64) + 0.68 * field(x, y, 32) + 0.13 * field(x, y, 4)
      return 0.18 + 0.6 * mist - 0.24 * Math.max(0, 1 - Math.abs(mist) * 13)
    }
    case 'vintage':
      return r > 0.95 ? 0.81 : 0.27 * r + 0.15 * field(x, y, 4) + 0.12 * field(x, y, 128)
  }
}

export function lookTile(look) {
  const key = 'look:' + look
  if (look === 'mosaic') return makeTile(key, null, mosaic)
  if (look === 'impression' || look === 'dots')
    return makeTile(key, null, (ctx) => dabs(ctx, look === 'dots'))
  return makeTile(key, (x, y, r) => printTone(look, x, y, r))
}

const heights = new Map()
export function boardTile({ kind, angle, shadow }) {
  if (!heights.has(kind)) {
    const values = new Float32Array(N * N)
    for (let i = 0; i < values.length; i++) values[i] = relief(kind, i % N, Math.floor(i / N), noise[i])
    heights.set(kind, values)
  }
  const surface = heights.get(kind)
  const dx = Math.cos((angle * tau) / 360),
    dy = Math.sin((angle * tau) / 360)
  return makeTile(
    [kind, angle, shadow].join(':'),
    (x, y) => {
      const nx = surface[index(x + 1, y)] - surface[index(x - 1, y)]
      const ny = surface[index(x, y + 1)] - surface[index(x, y - 1)]
      const tone = kind === 'wood' ? 0.34 : 0.15
      return tone * surface[index(x, y)] + (dx * nx + dy * ny) * shadow * 0.38
    },
    (ctx) => {
      if (kind === 'hanji' || kind === 'kraft') fibers(ctx, kind)
    },
  )
}
