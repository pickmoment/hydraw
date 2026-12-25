// Work in the medium's local coordinates. A touch redistributes the existing
// pigment along the gesture. It never samples the palette, base fill or board.
const side = 128
const cache = new WeakMap()
const pixels = new WeakMap()
function texture(tile) {
  if (!pixels.has(tile))
    pixels.set(tile, tile.getContext('2d').getImageData(0, 0, tile.width, tile.height).data)
  return pixels.get(tile)
}

function block(x, y, tile, matrix) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = side
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.save()
  const pattern = ctx.createPattern(tile, 'repeat')
  pattern.setTransform(matrix)
  ctx.fillStyle = pattern
  ctx.translate(-x, -y)
  ctx.fillRect(x, y, side, side)
  ctx.restore()
  return { x, y, canvas, ctx, left: side, top: side, right: 0, bottom: 0 }
}

// Use the nearest segment only once per pixel, independent of event frequency.
function segmentsByBlock(touch, bounds) {
  const groups = new Map()
  const r = touch.width / 2
  let distance = 0
  for (let k = 1; k < touch.points.length; k++) {
    const a = touch.points[k - 1],
      b = touch.points[k]
    const dx = b.x - a.x,
      dy = b.y - a.y
    const len = Math.hypot(dx, dy)
    if (!len) continue
    const segment = { a, dx, dy, len, ux: dx / len, uy: dy / len, distance }
    distance += len
    const left = Math.max(bounds.x, Math.min(a.x, b.x) - r),
      right = Math.min(bounds.x + bounds.w, Math.max(a.x, b.x) + r)
    const top = Math.max(bounds.y, Math.min(a.y, b.y) - r),
      bottom = Math.min(bounds.y + bounds.h, Math.max(a.y, b.y) + r)
    if (left > right || top > bottom) continue
    for (let y = Math.floor(top / side) * side; y < bottom; y += side)
      for (let x = Math.floor(left / side) * side; x < right; x += side) {
        const key = x + ',' + y
        if (!groups.has(key)) groups.set(key, { x, y, segments: [] })
        groups.get(key).segments.push(segment)
      }
  }
  return groups
}

// The diagonals correspond to the grain directions in tiles.js. Project
// the texture onto distance along the stroke and distance from its center.
// Interpolate premultiplied pigment, with a soft falloff at the brush edge.
function sweep(block, segments, touch, tile, medium, inverse) {
  const { x, y, ctx } = block
  const r = touch.width / 2
  const weight = new Float32Array(side * side)
  const direction = new Uint32Array(side * side)
  for (const [n, { a, dx, dy, len, ux, uy }] of segments.entries()) {
    const left = Math.max(0, Math.floor(a.x + Math.min(0, dx) - x - r)),
      right = Math.min(side, a.x + Math.max(0, dx) - x + r)
    const top = Math.max(0, Math.floor(a.y + Math.min(0, dy) - y - r)),
      bottom = Math.min(side, a.y + Math.max(0, dy) - y + r)
    for (let j = top; j < bottom; j++)
      for (let i = left; i < right; i++) {
        const u = x + i + 0.5 - a.x,
          v = y + j + 0.5 - a.y
        const along = Math.max(0, Math.min(len, u * ux + v * uy))
        const w = 1 - ((u - along * ux) ** 2 + (v - along * uy) ** 2) / (r * r)
        const index = j * side + i
        if (w > weight[index]) {
          weight[index] = w
          direction[index] = n
        }
      }
  }
  let mask
  if (touch.clip) {
    ctx.save()
    ctx.clearRect(0, 0, side, side)
    ctx.translate(-x, -y)
    ctx.fill(new Path2D(touch.clip), 'evenodd')
    mask = ctx.getImageData(0, 0, side, side).data
    ctx.restore()
  }
  const data = block.image.data
  const src = texture(tile),
    size = tile.width
  const diagonal = medium === 'marker' || medium === 'pencil' ? -1 : 1
  const stretch = medium === 'oil' || medium === 'marker' ? 0.58 : 0.34
  const grain = ['watercolor', 'pastel', 'ink', 'oil'].includes(medium) ? 0.2 : 0.4
  // The stroke stays in item space. Sample the original pigment in grain
  // space, turning the bristles along the gesture at the chosen grain size.
  const origin = inverse.transformPoint(touch.points[0])
  const { a: xx, b: yx, c: xy, d: yy } = inverse
  const step = Math.SQRT1_2 * Math.hypot(xx, yx)
  for (let i = 0; i < weight.length; i++) {
    const w = weight[i]
    if (!w || (mask && !mask[4 * i + 3])) continue
    // Limit resampling of a rotated or scaled pattern to the brush bounds.
    const col = i % side,
      row = Math.floor(i / side)
    block.left = Math.min(block.left, col)
    block.right = Math.max(block.right, col + 1)
    block.top = Math.min(block.top, row)
    block.bottom = Math.max(block.bottom, row + 1)
    const { ux, uy, a, distance } = segments[direction[i]]
    const px = x + col + 0.5 - a.x,
      py = y + row + 0.5 - a.y
    const along = (distance + px * ux + py * uy) * stretch
    const across = py * ux - px * uy
    const u = origin.x + (along - diagonal * across) * step
    const v = origin.y + (diagonal * along + across) * step
    const left = Math.floor(u),
      top = Math.floor(v)
    const du = u - left,
      dv = v - top
    const amount = touch.strength * w * w * (3 - 2 * w)
    const base = 4 * i
    let alpha = 0,
      red = 0,
      green = 0,
      blue = 0
    for (let j = 0; j < 4; j++) {
      const sx = (left + (j & 1)) & (size - 1)
      const sy = (top + (j >> 1)) & (size - 1)
      const pos = (sy * size + sx) * 4
      const coverage = src[pos + 3] * (j & 1 ? du : 1 - du) * (j & 2 ? dv : 1 - dv)
      alpha += coverage
      red += src[pos] * coverage
      green += src[pos + 1] * coverage
      blue += src[pos + 2] * coverage
    }
    // Retain the local wash. Sampling along the tangent preserves the
    // neighborhood's tone instead of importing a lighter or darker patch.
    alpha *= grain
    red *= grain
    green *= grain
    blue *= grain
    for (let j = -6; j <= 6; j++) {
      const tx = px + a.x + j * ux
      const ty = py + a.y + j * uy
      const sx = Math.floor(tx * xx + ty * xy) & (size - 1)
      const sy = Math.floor(tx * yx + ty * yy) & (size - 1)
      const pos = (sy * size + sx) * 4
      const coverage = (src[pos + 3] * (1 - grain)) / 13
      alpha += coverage
      red += src[pos] * coverage
      green += src[pos + 1] * coverage
      blue += src[pos + 2] * coverage
    }
    const keep = data[base + 3] * (1 - amount)
    const out = keep + alpha * amount
    if (out) {
      data[base] = (data[base] * keep + red * amount) / out
      data[base + 1] = (data[base + 1] * keep + green * amount) / out
      data[base + 2] = (data[base + 2] * keep + blue * amount) / out
    }
    data[base + 3] = out
  }
}

export function brushedTiles(tile, { touches, bounds, medium, grainScale, grainAngle }, matrix) {
  const old = cache.get(touches)
  if (
    old?.tile === tile &&
    old.bounds === bounds &&
    old.grainScale === grainScale &&
    old.grainAngle === grainAngle
  )
    return old.blocks
  const inverse = matrix.inverse()
  const blocks = new Map()
  for (const touch of touches) {
    for (const [key, { x, y, segments }] of segmentsByBlock(touch, bounds)) {
      if (!blocks.has(key)) {
        const b = block(x, y, tile, matrix)
        b.image = b.ctx.getImageData(0, 0, side, side)
        blocks.set(key, b)
      }
      sweep(blocks.get(key), segments, touch, tile, medium, inverse)
    }
  }
  const result = []
  for (const { x, y, left, right, top, bottom, canvas, ctx, image } of blocks.values()) {
    if (!right) continue
    const rect = `M${x + left} ${y + top}h${right - left}v${bottom - top}h-${right - left}Z`
    ctx.putImageData(image, 0, 0)
    result.push({ rect, canvas })
  }
  cache.set(touches, { tile, bounds, grainScale, grainAngle, blocks: result })
  return result
}
