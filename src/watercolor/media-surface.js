import { washFlow } from '../effects/tiles.js'

export const clamp = (value) => Math.max(0, Math.min(1, value))
export const lerp = (a, b, t) => a + (b - a) * t
export const rgb = (hex) =>
  hex
    .slice(1)
    .match(/../g)
    .map((channel) => parseInt(channel, 16))

// Stable paper, wood and canvas detail, independent of the input event rate.
export function grain(n) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return ((n ^ (n >>> 16)) | 0) / 2147483648
}

let paper
export function field(x, y) {
  paper ??= new Float32Array(512 * 512)
  const i = (x & 511) + (y & 511) * 512
  if (!paper[i]) paper[i] = washFlow(x & 511, y & 511) * 0.18
  return paper[i]
}

// Snapshot only the 64px squares touched or sampled by this gesture. A
// brush uses its closest pass over a pixel; airborne particles accumulate.
export function openSurface(canvas, mask, moisture) {
  const { width, height } = canvas
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const cols = Math.ceil(width / 64)
  const squares = new Map()
  const pending = new Set()
  let recent
  function tile(x, y) {
    const left = x & ~63,
      top = y & ~63
    if (recent && recent.left === left && recent.top === top) return recent
    const key = (y >> 6) * cols + (x >> 6)
    recent = squares.get(key)
    if (!recent) {
      const image = ctx.getImageData(left, top, 64, 64)
      recent = {
        left,
        top,
        image,
        before: image.data.slice(),
        score: new Float32Array(4096),
        film: moisture && new Uint8Array(256),
      }
      squares.set(key, recent)
    }
    return recent
  }

  function sample(x, y) {
    if (x < 0 || x >= width || y < 0 || y >= height || mask?.(x, y)) return null
    const i = (x & 63) + (y & 63) * 64
    return tile(x, y).before.subarray(i * 4, i * 4 + 4)
  }

  function deposit(x, y, color, opacity, score = 0, shade = 1, light = 0, lift = 0) {
    if (x < 0 || x >= width || y < 0 || y >= height) return
    const allowed = 1 - (mask?.(x, y) ?? 0)
    if (!allowed) return
    const square = tile(x, y)
    const i = (x & 63) + (y & 63) * 64
    const j = i * 4
    if (score) {
      if (square.score[i] >= Math.fround(score)) return
      square.score[i] = score
    }
    const data = square.image.data
    const base = score ? square.before : data
    const alpha = allowed * clamp(opacity)
    const under = (((1 - alpha) * base[j + 3]) / 255) * (1 - allowed * clamp(lift))
    const out = under + alpha
    if (!out && !data[j + 3]) return
    for (let c = 0; c < 3; c++) {
      const value = color[c] * shade + light
      data[j + c] = out ? (base[j + c] * under + value * alpha) / out : 0
    }
    data[j + 3] = 255 * out
    if (square.film) square.film[((y & 63) >> 2) * 16 + ((x & 63) >> 2)] = 1
    square.changed = true
    pending.add(square)
  }
  function flush() {
    for (const { image, left, top } of pending) ctx.putImageData(image, left, top)
    pending.clear()
  }
  function finish(onTile, cancel = false, expires = 0) {
    for (const { changed, image, before, left, top, film } of squares.values()) {
      if (!changed) continue
      if (cancel) {
        image.data.set(before)
        ctx.putImageData(image, left, top)
      } else {
        // A provisional stroke must never change the next brush's moisture.
        if (film)
          for (let i = 0; i < film.length; i++) {
            if (film[i])
              moisture[((top >> 2) + (i >> 4)) * Math.ceil(width / 4) + (left >> 2) + (i & 15)] = expires
          }
        onTile?.(left, top)
      }
    }
  }
  return { ctx, width, height, sample, deposit, flush, finish }
}
