import { trace, outline } from './contours.js'
import { dividerEdges } from './dividers.js'

// Two sliding windows give O(width * height) dilation, independent of gap size.
function dilate(src, w, h, before, after) {
  const temp = new Uint8Array(src.length),
    out = new Uint8Array(src.length)
  for (let y = 0; y < h; ++y) {
    const i = y * w
    for (let x = -after, sum = 0; x < w; ++x) {
      if (x + after < w) sum += src[i + x + after]
      if (x > before) sum -= src[i + x - before - 1]
      if (x >= 0 && sum) temp[i + x] = 1
    }
  }
  for (let x = 0; x < w; ++x) {
    for (let y = -after, sum = 0; y < h; ++y) {
      if (y + after < h) sum += temp[(y + after) * w + x]
      if (y > before) sum -= temp[(y - before - 1) * w + x]
      if (y >= 0 && sum) out[y * w + x] = 1
    }
  }
  return out
}

export function flood(walls, w, h, seed, queue, edges) {
  if (walls?.[seed]) return null
  const region = new Uint8Array(w * h)
  let head = 0,
    tail = 0
  function visit(i) {
    if (walls?.[i] || region[i]) return
    region[i] = 1
    queue[tail++] = i
  }
  visit(seed)
  while (head < tail) {
    const i = queue[head++]
    if (i < w || i >= (h - 1) * w || i % w === 0 || i % w === w - 1) return null
    const cuts = edges?.[i] ?? 0
    if (!(cuts & 1)) visit(i - 1)
    if (!(cuts & 2)) visit(i + 1)
    if (!(cuts & 4)) visit(i - w)
    if (!(cuts & 8)) visit(i + w)
  }
  return { region, size: tail }
}

export function regionPath(region, w, h, pad = 0) {
  return trace(region, w, h, 0.3, 0.5 - pad, 0.5 - pad, 1)
    .map((p) => outline(p, 0.48, 0.7))
    .join('')
}

export function fillRegion(maskCanvas, x, y, gap = 0) {
  const { width, height } = maskCanvas
  const lines = maskCanvas.getContext('2d').getImageData(0, 0, width, height)
  return traceFill({ width, height, data: lines.data }, x, y, gap)?.d ?? null
}

export function traceFill({ width, height, data, labels, dividers }, x, y, gap = 0, reuseWhole = false) {
  if (!(x >= 0 && y >= 0 && x < width && y < height)) return null
  const index = Math.floor(y) * width + Math.floor(x)
  if (data[index * 4 + 3] > 80) return null
  const label = labels?.[index]
  // A shape may extend past the artboard. Close its visible portion at the
  // edge while still rejecting unbounded fills on the surrounding paper.
  const pad = label ? 1 : 0
  const w = width + pad * 2,
    h = height + pad * 2
  const seed = (Math.floor(y) + pad) * w + Math.floor(x) + pad
  const edges = dividerEdges(dividers, w, h, pad)
  const walls = new Uint8Array(w * h),
    queue = new Uint32Array(w * h)
  if (pad) walls.fill(1)
  let undivided = !!label
  for (let row = 0; row < height; ++row) {
    let j = (row + pad) * w + pad
    for (let i = row * width, end = i + width; i < end; ++i, ++j) {
      if (labels && labels[i] !== label) walls[j] = 1
      else {
        walls[j] = data[i * 4 + 3] > 80
        if (walls[j]) undivided = false
      }
    }
  }
  // Grow the walls, flood the remaining interior, then undo that growth.
  // Swapping the radii keeps the outlines centered even for odd pixel gaps.
  let region
  const size = Math.min(Math.round(gap), Math.min(w, h) - 1)
  if (size > 0 && !undivided) {
    const a = size >> 1,
      b = size - a
    region = flood(dilate(walls, w, h, a, b), w, h, seed, queue, edges)?.region
    if (region) {
      region = dilate(region, w, h, b, a)
      if (edges) {
        // Undo gap expansion only on the seed's side of each divider.
        for (let i = 0; i < region.length; i++) region[i] = walls[i] || !region[i]
        region = flood(region, w, h, seed, queue, edges)?.region
      }
    }
  }
  // A wide gap may cover the entire seed in details such as a drawn eye.
  if (!region) region = flood(walls, w, h, seed, queue, edges)?.region
  if (!region) return null
  // A single object can contain several disconnected islands. Only
  // recolor the original if every pixel of that object belongs to this region.
  if (undivided) {
    for (let i = 0; i < region.length; ++i) {
      if (!walls[i] && !region[i]) {
        undivided = false
        break
      }
    }
  }
  if (undivided && reuseWhole) return { wholeLabel: label }
  // Gap closing must never paint through an existing wall.
  for (let i = 0; i < region.length; i++) if (walls[i]) region[i] = 0
  const d = regionPath(region, w, h, pad)
  return d ? { d, wholeLabel: undivided ? label : 0 } : null
}
