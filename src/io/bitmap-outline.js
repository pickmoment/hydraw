function border(width, height) {
  const indices = []
  for (let x = 0; x < width; x++) {
    indices.push(x)
    if (height > 1) indices.push((height - 1) * width + x)
  }
  for (let y = 1; y < height - 1; y++) {
    indices.push(y * width)
    if (width > 1) indices.push(y * width + width - 1)
  }
  return indices
}

function median(values) {
  values.sort((a, b) => a - b)
  return values[Math.floor(values.length / 2)]
}

export function foregroundMask({ data, width, height }, sensitivity = 50, minArea = 1) {
  const mask = new Uint8Array(width * height)
  let peak = 0
  for (let j = 3; j < data.length; j += 4) peak = Math.max(peak, data[j])
  if (!peak) return mask
  const detail = Math.max(0, Math.min(100, sensitivity)) / 100
  const frame = border(width, height)
  // A clear margin supplies its own matte. Scale the coverage threshold to
  // the subject's opacity, even when the whole drawing is translucent. Use
  // the tenth percentile to ignore an occasional clear speck on opaque paper.
  const alphas = frame.map((i) => data[i * 4 + 3]).sort((a, b) => a - b)
  const base = alphas[Math.floor((alphas.length - 1) / 10)]
  if (base <= peak / 4) {
    const cutoff = base + (peak - base) * (0.85 - 0.8 * detail)
    for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] >= cutoff
    return mask
  }

  // A subject can touch the frame or cover a corner. Use the median over
  // all sides, and tolerate the normal variation on shaded paper. Cap the
  // allowance so a busy border cannot hide a strongly contrasting subject.
  const visible = frame.filter((i) => data[i * 4 + 3] > peak / 4)
  const [r, g, b] = [0, 1, 2].map((c) => median(visible.map((i) => data[i * 4 + c])))
  function contrast(i) {
    const j = i * 4
    return Math.max(Math.abs(data[j] - r), Math.abs(data[j + 1] - g), Math.abs(data[j + 2] - b))
  }
  const spread = median(visible.map(contrast))
  const tolerance = Math.min(30, 2 * spread) + 4 + 56 * (1 - detail)
  for (let i = 0; i < mask.length; i++) mask[i] = contrast(i) * data[i * 4 + 3] > tolerance * peak
  // On textured objects, scattered pixels can match the estimated paper
  // color. Ignore tiny enclosed matches, but keep actual transparent holes.
  if (minArea > 1) {
    const queue = new Uint32Array(mask.length)
    for (const i of frame) if (!mask[i]) mark(mask, width, queue, i)
    for (let i = 0; i < mask.length; i++) {
      if (mask[i]) continue
      const count = mark(mask, width, queue, i)
      if (count < minArea && queue.subarray(0, count).every((p) => data[p * 4 + 3]))
        for (let k = 0; k < count; k++) mask[queue[k]] = 1
    }
    for (let i = 0; i < mask.length; i++) mask[i] &= 1
  }
  return mask
}

// Mark one component with 2, following the fill tool's four neighbours.
// The queue doubles as the list of pixels to erase for small components.
function mark(mask, width, queue, start) {
  const value = mask[start]
  let count = 0
  function visit(i) {
    if (mask[i] !== value) return
    mask[i] = 2
    queue[count++] = i
  }
  visit(start)
  for (let k = 0; k < count; k++) {
    const i = queue[k]
    if (i % width) visit(i - 1)
    if ((i + 1) % width) visit(i + 1)
    if (i >= width) visit(i - width)
    if (i + width < mask.length) visit(i + width)
  }
  return count
}

export function outlineMask(pixels, sensitivity = 50, minArea = 1) {
  const { width, height } = pixels
  const mask = foregroundMask(pixels, sensitivity)
  const queue = new Uint32Array(mask.length)
  // Only the background reachable from the frame is outside. Enclosed
  // pixels count toward the silhouette's area, even for a thin hollow ring.
  for (const i of border(width, height)) if (!mask[i]) mark(mask, width, queue, i)
  if (!mask.includes(2)) return mask.fill(0)
  for (let i = 0; i < mask.length; i++) mask[i] = mask[i] !== 2
  if (minArea > 1) {
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] !== 1) continue
      const count = mark(mask, width, queue, i)
      if (count < minArea) for (let k = 0; k < count; k++) mask[queue[k]] = 0
    }
    for (let i = 0; i < mask.length; i++) mask[i] >>= 1
  }
  return mask
}
