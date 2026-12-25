// Measure local changes, not distance from a fixed palette. A long gradient
// can stay in one part, and a change of hue alone can separate two parts.
export function contourLabels({ data, width, height }, foreground, sensitivity = 50, minArea = 1) {
  const labels = new Int32Array(width * height)
  const detail = Math.max(0, Math.min(100, sensitivity)) / 100
  const cutoff = 8 + 72 * (1 - detail) ** 2
  function contrast(i, a, b) {
    if (!foreground[a]) a = i
    if (!foreground[b]) b = i
    for (let c = 0; c < 4; c++) {
      const left = data[4 * a + c],
        center = data[4 * i + c],
        right = data[4 * b + c]
      if (Math.max(left, center, right) - Math.min(left, center, right) > cutoff) return true
    }
    return false
  }
  // Reserve high-contrast pixels for later, including both sides of an
  // antialiased seam. They should not become a thin third region.
  for (let i = 0; i < labels.length; i++) {
    if (!foreground[i]) continue
    const x = i % width
    if (contrast(i, x ? i - 1 : i, x + 1 < width ? i + 1 : i) || contrast(i, i - width, i + width))
      labels[i] = -1
  }

  const queue = new Uint32Array(labels.length)
  let end = 0,
    part = 1
  function visit(i, target) {
    if (foreground[i] && labels[i] === target) {
      labels[i] = part
      queue[end++] = i
    }
  }
  function expand(i, target) {
    if (i % width) visit(i - 1, target)
    if ((i + 1) % width) visit(i + 1, target)
    visit(i - width, target)
    visit(i + width, target)
  }

  // Tiny patches inside a texture would each grow into a separate face.
  // Scale the seed area with image size and the user's detail setting.
  // The final area filter runs after narrow parts have regained their edges.
  const minSeed = Math.max(2, Math.sqrt(labels.length * minArea) / 16)
  for (let i = 0; i < labels.length; i++) {
    if (!foreground[i] || labels[i]) continue
    const start = end
    part++
    visit(i, 0)
    for (let k = start; k < end; k++) expand(queue[k], 0)
    if (end - start < minSeed) while (end > start) labels[queue[--end]] = -1
  }
  // Simultaneous growth meets at a single shared edge and never crosses
  // transparent gaps. Isolated objects without an interior retain their outline.
  for (let k = 0; k < end; k++) {
    part = labels[queue[k]]
    expand(queue[k], -1)
  }
  for (let i = 0; i < labels.length; i++) if (labels[i] === -1) labels[i] = 1
  if (labels.every((value) => value === labels[0])) labels.fill(0)
  return labels
}
