import { outline, trace } from '../geometry/contours.js'
import { pos } from '../geometry/common.js'
import { sharedEdges, inkLines } from './bitmap-sketch.js'
import { foregroundMask, outlineMask } from './bitmap-outline.js'
import { contourLabels } from './bitmap-contours.js'

// Use full channel precision for palettes and gradients (including gray
// ramps). For photos, bound the number of samples with a coarser histogram.
function histogram(data, labels, exact) {
  const bins = new Map()
  const samples = []
  for (let i = 0; i < labels.length; i++) {
    const j = 4 * i
    if (!data[j + 3]) continue
    const key = exact
      ? (data[j] << 24) | (data[j + 1] << 16) | (data[j + 2] << 8) | data[j + 3]
      : ((data[j] >> 3) << 13) |
        ((data[j + 1] >> 3) << 8) |
        ((data[j + 2] >> 3) << 3) |
        (data[j + 3] >> 5)
    let label = bins.get(key)
    if (!label) {
      if (exact && samples.length === 4096) return
      label = samples.push({ n: 0, rgba: [0, 0, 0, 0], distance: Infinity })
      bins.set(key, label)
    }
    labels[i] = label
    const sample = samples[label - 1]
    sample.n++
    for (let c = 0; c < 4; c++) sample.rgba[c] += data[j + c]
  }
  for (const s of samples) s.rgba = s.rgba.map((v) => v / s.n)
  return samples
}

function quantize(data, limit) {
  const labels = new Uint32Array(data.length / 4)
  const samples = histogram(data, labels, true) ?? histogram(data, labels, false)
  if (samples.length <= limit) return { labels, palette: samples.map((s) => s.rgba.map(Math.round)) }

  function distance(a, b) {
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 + (a[3] - b[3]) ** 2
  }
  // Seed with the most common color, then favor distinct, frequent colors.
  const palette = []
  let seed = samples.reduce((a, b) => (a.n >= b.n ? a : b))
  while (seed && palette.length < limit) {
    const color = seed.rgba
    palette.push(color)
    seed = null
    let best = 0
    for (const s of samples) {
      s.distance = Math.min(s.distance, distance(s.rgba, color))
      const score = s.distance * Math.sqrt(s.n)
      if (score > best) {
        seed = s
        best = score
      }
    }
  }
  for (let round = 0; round < 5; round++) {
    const sums = palette.map(() => [0, 0, 0, 0, 0])
    let changed = false
    for (const s of samples) {
      let best = Infinity,
        index
      for (let k = 0; k < palette.length; k++) {
        const d = distance(s.rgba, palette[k])
        if (d < best) {
          index = k
          best = d
        }
      }
      if (s.index !== index) changed = true
      s.index = index
      const sum = sums[index]
      for (let c = 0; c < 4; c++) sum[c] += s.rgba[c] * s.n
      sum[4] += s.n
    }
    if (!changed) break
    for (const [k, sum] of sums.entries())
      if (sum[4]) palette[k] = sum.slice(0, 4).map((v) => v / sum[4])
  }
  // Zero is reserved for the transparent background.
  for (let i = 0; i < labels.length; i++) if (labels[i]) labels[i] = samples[labels[i] - 1].index + 1
  return { labels, palette: palette.map((color) => color.map(Math.round)) }
}

function neighbors(i, width, length, visit) {
  if (i % width) visit(i - 1)
  if ((i + 1) % width) visit(i + 1)
  if (i >= width) visit(i - width)
  if (i + width < length) visit(i + width)
}

// Reuse the queue for every connected component, including one-pixel islands.
function eachRegion(labels, width, queue, process) {
  const seen = new Uint8Array(labels.length)
  for (let start = 0; start < labels.length; start++) {
    const color = labels[start]
    if (!color || seen[start]) continue
    let count = 0
    function visit(i) {
      if (seen[i] || labels[i] !== color) return
      seen[i] = 1
      queue[count++] = i
    }
    visit(start)
    for (let k = 0; k < count; k++) neighbors(queue[k], width, labels.length, visit)
    process(color, count)
  }
}

// Grow retained regions into speckles in order of distance. Never cross a
// transparent pixel. A second flood joins neighbors that now share a color.
function removeSpeckles(labels, width, queue, minArea, maxRegions) {
  const region = new Uint32Array(labels.length)
  const sizes = []
  eachRegion(labels, width, queue, (_, count) => {
    for (let k = 0; k < count; k++) region[queue[k]] = sizes.length
    sizes.push(count)
  })
  if (sizes.length <= maxRegions && sizes.every((size) => size >= minArea)) return
  // A histogram avoids sorting millions of one-pixel regions. Distribute the
  // last slots across equally sized regions so the whole image is represented.
  const counts = new Uint32Array(labels.length + 1)
  let largest = 0
  for (const size of sizes) {
    counts[size]++
    largest = Math.max(largest, size)
  }
  let threshold = largest,
    slots = maxRegions
  while (threshold > minArea && counts[threshold] <= slots) {
    slots -= counts[threshold--]
  }
  slots = Math.min(slots, counts[threshold])
  const keep = new Uint8Array(sizes.length)
  let carry = 0
  for (let i = 0; i < sizes.length; i++) {
    if (sizes[i] > threshold) keep[i] = 1
    if (sizes[i] === threshold) {
      carry += slots
      if (carry >= counts[threshold]) {
        keep[i] = 1
        carry -= counts[threshold]
      }
    }
  }
  let end = 0
  const remaining = new Uint8Array(labels.length)
  for (let i = 0; i < labels.length; i++) {
    if (!labels[i]) continue
    if (keep[region[i]]) queue[end++] = i
    else {
      remaining[i] = 1
      labels[i] = 0
    }
  }
  let seed
  function grow(i) {
    if (!remaining[i]) return
    remaining[i] = 0
    labels[i] = labels[seed]
    queue[end++] = i
  }
  for (let k = 0; k < end; k++) {
    seed = queue[k]
    neighbors(seed, width, labels.length, grow)
  }
}

function contourPath(loop, pixelArt) {
  if (pixelArt) {
    // Each sample sits at the midpoint of a pixel edge. Two perpendicular
    // edges meet at their shared integer corner, including around holes.
    const corners = []
    for (let i = 0; i < loop.length; i++) {
      const a = loop.at(i - 1),
        b = loop[i]
      if (a.x !== b.x && a.y !== b.y)
        corners.push(pos({ x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) }))
    }
    return 'M' + corners.join('L') + 'Z'
  }
  if (loop.length < 16) return outline(loop, 0.45, 0.6)
  // Average the pixel staircase before fitting curves. Keep sharp turns
  // and thin tips in place when the average would move them too far.
  const points = loop.map((p, i) => {
    let x = 0,
      y = 0
    for (let k = -2; k <= 2; k++) {
      const q = loop[(i + k + loop.length) % loop.length]
      x += q.x
      y += q.y
    }
    x /= 5
    y /= 5
    return (x - p.x) ** 2 + (y - p.y) ** 2 > 0.25 ? p : { x, y }
  })
  return outline(points, 0.62, 0.8) || outline(loop, 0.45, 0.6)
}

function regionPath(queue, count, width, height) {
  let left = width,
    right = 0,
    top = Infinity,
    bottom = 0
  for (let k = 0; k < count; k++) {
    const x = queue[k] % width,
      y = Math.floor(queue[k] / width)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  if (count === (right - left + 1) * (bottom - top + 1))
    return `M${left} ${top}H${right + 1}V${bottom + 1}H${left}Z`
  // A clear border closes contours at image edges. Trace the whole component
  // together so holes stay attached when the user moves the shape.
  const w = right - left + 3,
    h = bottom - top + 3
  const mask = new Uint8Array(w * h)
  for (let k = 0; k < count; k++) {
    const i = queue[k]
    mask[(Math.floor(i / width) - top + 1) * w + (i % width) - left + 1] = 1
  }
  const pixelArt = Math.max(width, height) <= 64
  // Let adjacent curves overlap slightly to reduce antialiasing seams.
  const loops = trace(mask, w, h, pixelArt ? 0.5 : 0.32, left - 0.5, top - 0.5, 1)
  return loops
    .map((loop) => {
      for (const point of loop) {
        point.x = Math.min(width, Math.max(0, point.x))
        point.y = Math.min(height, Math.max(0, point.y))
      }
      return contourPath(loop, pixelArt || loop.length === 4)
    })
    .join('')
}

export function convertBitmap({
  pixels,
  colors = 12,
  minArea = 1,
  regions = 512,
  mode,
  threshold,
  sensitivity = 50,
}) {
  if (mode === 'ink') return { dividers: inkLines(pixels, threshold, minArea) }
  const { data, width, height } = pixels
  if (mode === 'outline') {
    const mask = outlineMask(pixels, sensitivity, minArea)
    return { dividers: sharedEdges(mask, width, height) }
  }
  const queue = new Uint32Array(width * height)
  function clean(labels) {
    removeSpeckles(labels, width, queue, Math.max(1, minArea), Math.min(10000, regions))
  }
  if (mode === 'contours') {
    const mask = foregroundMask(pixels, sensitivity, minArea)
    const labels = contourLabels(pixels, mask, sensitivity, minArea)
    clean(labels)
    return { dividers: sharedEdges(labels, width, height) }
  }
  const { labels, palette } = quantize(data, Math.min(256, Math.max(1, colors)))
  if (palette.length) clean(labels)
  // Work from the same cleaned labels as the fills. Fitted contours overlap
  // for antialiasing and cannot reliably recover the original interfaces.
  const dividers = mode === 'sketch' || mode === 'both' ? sharedEdges(labels, width, height) : null
  if (mode === 'sketch') return { dividers }
  const items = []
  eachRegion(labels, width, queue, (color, count) => {
    const rgba = palette[color - 1]
    const fill =
      '#' +
      rgba
        .slice(0, 3)
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
    const d = regionPath(queue, count, width, height)
    if (d) items.push({ d, fill, rule: 'evenodd', ...(rgba[3] < 255 && { opacity: rgba[3] / 255 }) })
  })
  return mode === 'both' ? { dividers, shapes: items } : items
}

export function vectorize(pixels, colors, minArea, regions) {
  return convertBitmap({ pixels, colors, minArea, regions })
}
