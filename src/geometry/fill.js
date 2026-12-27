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
  // Keep the vertical pass sequential too, even on a 4096px-wide canvas.
  const sums = new Uint32Array(w)
  for (let y = -after; y < h; ++y) {
    const add = (y + after) * w
    const remove = (y - before - 1) * w
    if (y + after < h) for (let x = 0; x < w; x++) sums[x] += temp[add + x]
    if (remove >= 0) for (let x = 0; x < w; x++) sums[x] -= temp[remove + x]
    if (y >= 0) for (let x = 0; x < w; x++) out[y * w + x] = sums[x] > 0
  }
  return out
}

// A pending seed represents a horizontal span. A vertical divider on the
// next row splits it even if the current row is completely unobstructed.
export function flood(walls, w, h, seed, edges, spans) {
  if (walls?.[seed]) return null
  const region = new Uint8Array(w * h)
  const pending = [seed]
  let size = 0
  let top = h,
    bottom = 0,
    left = w,
    right = 0
  while (pending.length) {
    const i = pending.pop()
    if (region[i]) continue
    const row = Math.floor(i / w)
    if (!row || row === h - 1) return null
    const start = row * w,
      end = start + w - 1
    let a = i,
      b = i
    while (a > start && !walls?.[a - 1] && !(edges?.[a] & 1)) a--
    while (b < end && !walls?.[b + 1] && !(edges?.[b] & 2)) b++
    if (a === start || b === end) return null
    spans?.push(a, b)
    region.fill(1, a, b + 1)
    size += b - a + 1
    top = Math.min(top, row)
    bottom = Math.max(bottom, row)
    left = Math.min(left, a - start)
    right = Math.max(right, b - start)
    let up = false,
      down = false
    for (let j = a; j <= b; ++j) {
      const cuts = edges?.[j] ?? 0
      if (region[j - w] || walls?.[j - w] || cuts & 4) up = false
      else if (!up || edges?.[j - w] & 1) {
        pending.push(j - w)
        up = true
      }
      if (region[j + w] || walls?.[j + w] || cuts & 8) down = false
      else if (!down || edges?.[j + w] & 1) {
        pending.push(j + w)
        down = true
      }
    }
  }
  return { region, size, left, right, top, bottom }
}

export function regionPath(region, w, h, pad = 0, bounds, ox = 0, oy = 0) {
  if (bounds) {
    const { left, top, right, bottom } = bounds
    const width = right - left + 3,
      height = bottom - top + 3
    if (width * height < (w * h) / 2) {
      const crop = new Uint8Array(width * height)
      for (let y = 0; y < height; y++) {
        const i = (top - 1 + y) * w + left - 1
        crop.set(region.subarray(i, i + width), y * width)
      }
      return regionPath(crop, width, height, pad, null, ox + left - 1, oy + top - 1)
    }
  }
  return trace(region, w, h, 0.3, 0.5 + ox - pad, 0.5 + oy - pad, 1)
    .map((p) => outline(p, 0.48, 0.7))
    .join('')
}

export function fillRegion(maskCanvas, x, y, gap = 0) {
  const { width, height } = maskCanvas
  const lines = maskCanvas.getContext('2d').getImageData(0, 0, width, height)
  return traceFill({ width, height, data: lines.data }, x, y, gap)?.d ?? null
}

// Symmetry can alternate between distant cells at every sample. Index the
// solved horizontal runs instead of retaining a full bitmap for every cell.
function components(w) {
  const rows = []
  let count = 0
  return {
    get(seed) {
      return rows[Math.floor(seed / w)]?.find((run) => seed >= run.a && seed <= run.b)?.result
    },
    put(spans, result) {
      if (count + spans.length > 131072) {
        rows.length = 0
        count = 0
        if (spans.length > 131072) return
      }
      count += spans.length
      for (let i = 0; i < spans.length; i += 2) {
        const a = spans[i],
          b = spans[i + 1]
        const row = (rows[Math.floor(a / w)] ??= [])
        row.push({ a, b, result })
      }
    },
  }
}

// One empty pixel outside the paper lets marching squares trace the frame
// and any holes in the background without adding a guide to the drawing.
export function sketchGrid(width, height, dividers) {
  const w = width + 2,
    h = height + 2
  const frame = `M0 0H${width}V${height}H0Z`
  const edges = dividerEdges([...dividers, frame], w, h, 1)
  let scratch
  return {
    w,
    index: (x, y) => (Math.floor(y) + 1) * w + Math.floor(x) + 1,
    measure(seed, { spans, bridges } = {}) {
      let cuts = edges
      if (bridges) {
        scratch ??= new Uint8Array(edges.length)
        scratch.set(edges)
        cuts = dividerEdges(bridges, w, h, 1, scratch)
      }
      const area = flood(null, w, h, seed, cuts, spans)
      // A loose line that doesn't partition the paper still needs gap repair.
      return area?.size === width * height ? null : area
    },
    coversFrame({ left, right, top, bottom, region }) {
      if (left !== 1 || right !== width || top !== 1 || bottom !== height) return false
      for (let x = 1; x <= width; x++) if (!region[w + x] || !region[height * w + x]) return false
      for (let y = 1; y <= height; y++) if (!region[y * w + 1] || !region[y * w + width]) return false
      return true
    },
    path: (area) => area && regionPath(area.region, w, h, 1, area),
  }
}

// Hover, drag and symmetry probes often sample one sketch many times.
let sketch
function sketchFill(width, height, dividers, x, y) {
  if (!dividers?.length || !(x >= 0 && y >= 0 && x < width && y < height)) return null
  if (
    sketch?.width !== width ||
    sketch.height !== height ||
    sketch.paths.length !== dividers.length ||
    dividers.some((d, i) => sketch.paths[i] !== d)
  ) {
    const grid = sketchGrid(width, height, dividers)
    sketch = {
      width,
      height,
      paths: dividers.slice(),
      grid,
      cells: components(grid.w),
    }
  }
  const { grid, cells } = sketch
  const index = grid.index(x, y)
  let d = cells.get(index)
  if (d === undefined) {
    const spans = []
    d = grid.path(grid.measure(index, { spans }))
    cells.put(spans, d)
  }
  return d ? { d, wholeLabel: 0 } : null
}

// Only choose a shrunken interior pixel whose reverse dilation covers the
// original click. Its entire rectangle is free of ink, including the seed.
function interiorSeed(grown, w, h, seed, a, b) {
  if (!grown[seed]) return seed
  const sx = seed % w,
    sy = Math.floor(seed / w)
  let closest,
    best = Infinity
  for (let y = Math.max(0, sy - b); y <= Math.min(h - 1, sy + a); y++) {
    for (let x = Math.max(0, sx - b); x <= Math.min(w - 1, sx + a); x++) {
      const dist = (x - sx) ** 2 + (y - sy) ** 2
      if (dist < best && !grown[y * w + x]) {
        best = dist
        closest = y * w + x
      }
    }
  }
  return closest
}

export function traceFill(mask, x, y, gap = 0, reuseWhole = false) {
  const { width, height, labels } = mask
  if (!(x >= 0 && y >= 0 && x < width && y < height)) return null
  const index = Math.floor(y) * width + Math.floor(x)
  return prepareFill(mask, gap, labels?.[index])(x, y, reuseWhole)
}

// Repeated samples on the same boundary share the wall and divider planes.
export function prepareFill(
  { width, height, data, labels, dividers, ox = 0, oy = 0, cropped },
  gap,
  label,
) {
  if (!data && !labels) {
    return (x, y) => sketchFill(width, height, dividers, x, y)
  }
  // Only the real paper edge can close a sketch. An object label already
  // bounds the selected surface, even in a cropped mask.
  const pad = label || (!cropped && dividers?.length) ? 1 : 0
  const w = width + pad * 2,
    h = height + pad * 2
  const edges = dividerEdges(dividers, w, h, pad)
  const walls = new Uint8Array(w * h)
  if (pad) walls.fill(1)
  let undivided = !!label,
    labelSize = 0,
    ink = false
  for (let row = 0; row < height; ++row) {
    let j = (row + pad) * w + pad
    for (let i = row * width, end = i + width; i < end; ++i, ++j) {
      if (labels && labels[i] !== label) walls[j] = 1
      else {
        walls[j] = data[i * 4 + 3] > 80
        if (walls[j]) {
          undivided = false
          ink = true
        } else labelSize++
      }
    }
  }
  // Grow the walls, flood the remaining interior, then undo that growth.
  // Swapping the radii keeps the outlines centered even for odd pixel gaps.
  const size = Math.min(Math.round(gap), Math.min(w, h) - 1)
  const a = size >> 1,
    b = size - a
  const grown = size > 0 && ink ? dilate(walls, w, h, a, b) : null
  const cells = !grown && components(w)
  let last
  return (x, y, reuseWhole = false) => {
    x = Math.floor(x) - ox
    y = Math.floor(y) - oy
    if (x < 0 || y < 0 || x >= width || y >= height) return null
    const seed = (y + pad) * w + x + pad
    if (walls[seed]) return null
    const cached = cells ? cells.get(seed) : !grown[seed] && last?.region[seed] && last
    if (cached?.wholeLabel && reuseWhole) return { wholeLabel: label }
    if (cached?.d) return { d: cached.d, wholeLabel: cached.wholeLabel }
    const spans = cells ? [] : undefined
    let region, area
    if (grown) {
      const center = interiorSeed(grown, w, h, seed, a, b)
      if (center != null) {
        const inner = flood(grown, w, h, center, edges)
        if (!inner && !edges) return null
        if (inner) region = dilate(inner.region, w, h, b, a)
      }
      if (region && edges) {
        // Undo gap expansion only on the seed's side of each divider.
        for (let i = 0; i < region.length; i++) region[i] = walls[i] || !region[i]
        area = flood(region, w, h, seed, edges)
        region = area?.region
      }
    }
    // A wide gap may cover the entire seed in details such as a drawn eye.
    if (!region) {
      area = flood(walls, w, h, seed, edges, spans)
      region = area?.region
    }
    if (!region || (!label && edges && area.size === width * height)) return null
    // A single object can contain several disconnected islands. Only
    // recolor the original if every pixel of that object belongs to this region.
    const wholeLabel = undivided && area.size === labelSize ? label : 0
    if (wholeLabel && reuseWhole) return { wholeLabel }
    const d = regionPath(region, w, h, pad, area, ox, oy)
    if (cells) cells.put(spans, { d, wholeLabel })
    else last = { region, d, wholeLabel }
    return d ? { d, wholeLabel } : null
  }
}
