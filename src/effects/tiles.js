// All media share a periodic noise field. Sampling in document units keeps
// the grain fixed when zooming, replaying a drawing or exporting at 3×.
const N = 256,
  tau = 2 * Math.PI
const noise = new Float32Array(N * N)
let seed = 1819
function next() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
for (let i = 0; i < noise.length; i++) noise[i] = next() * 2 - 1
const index = (x, y) => (x & 255) + ((y & 255) << 8)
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
  for (let i = 0; i < (long ? 620 : 390); i++) {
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
function pigment(kind, x, y, r) {
  const wash = field(x, y, 32) + 0.45 * field(x, y, 16)
  switch (kind) {
    case 'watercolor':
      return (
        0.22 +
        wash * 0.32 +
        field(x, y, 8) * 0.085 +
        r * 0.07 -
        Math.max(0, 1 - Math.abs(wash - 0.23) * 12) * 0.21
      )
    case 'pencil': {
      const t = x + y + 1.2 * field(x, y, 16)
      return 0.16 + field(t, y, 1, 32) * 0.45 + field(x - y, x, 2, 16) * 0.16 + r * 0.18
    }
    case 'crayon': {
      const wax = field(x, y, 2) * 0.6 + r * 0.5 + field(x, y - x, 32, 4) * 0.3
      return wax > 0.38 ? 0.4 + wax * 0.6 : 0.18 * wax - 0.04
    }
    case 'oil': {
      const t = y - x + 10 * field(x, y, 32) + 4 * field(x, y, 16)
      const ridge = field(x, t, 32, 2) - field(x, t + 1, 32, 2)
      return ridge * 0.52 + 0.18 * field(x, t, 16, 4) + 0.12 * wash + r * 0.045
    }
    case 'pastel':
      return 0.3 + 0.18 * wash + 0.16 * field(x, y, 4) + 0.22 * r + (r > 0.83 ? 0.25 : 0)
    case 'marker': {
      const t = y + x + 1.6 * field(x, y, 32)
      const band = Math.cos((tau * t) / 16)
      return (
        0.13 + 0.07 * field(x, t, 64, 8) + 0.04 * field(x, t, 32, 1) - 0.34 * smooth(Math.max(0, band))
      )
    }
  }
}

const tiles = new Map()
function makeTile(key, sample, finish) {
  if (tiles.has(key)) return tiles.get(key)
  const c = document.createElement('canvas')
  c.width = c.height = N
  const ctx = c.getContext('2d')
  const pixels = ctx.createImageData(N, N)
  const data = pixels.data
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = index(x, y),
        value = sample(x, y, noise[i])
      data[i * 4] = value > 0 ? 255 : 38
      data[i * 4 + 1] = value > 0 ? 253 : 28
      data[i * 4 + 2] = value > 0 ? 247 : 39
      data[i * 4 + 3] = 255 * Math.abs(value)
    }
  ctx.putImageData(pixels, 0, 0)
  finish?.(ctx)
  if (tiles.size >= 24) tiles.delete(tiles.keys().next().value)
  tiles.set(key, c)
  return c
}

export function mediumTile(kind) {
  return makeTile(kind, (x, y, r) => pigment(kind, x, y, r))
}

const heights = new Map()
export function boardTile({ kind, angle, shadow }) {
  if (!heights.has(kind)) {
    const values = new Float32Array(N * N)
    for (let i = 0; i < values.length; i++) values[i] = relief(kind, i % N, i >> 8, noise[i])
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
