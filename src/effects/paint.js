import paper from 'paper'
import { boardTile, mediumTile, washFlow } from './tiles.js'
import { boardResponse, hasLook, media } from './materials.js'
import { addLook } from './looks.js'
import { brushedTiles } from './touch.js'

// Displace a render-only copy. Editing, picking and filling still use the
// original vector outline. Preserve corners when subdividing long lines.
const washes = new WeakMap()
export function washPaint(p) {
  if (p.medium !== 'wetwash' || p.stroke || !p.strength || p.character === 0) return p
  if (washes.has(p)) return washes.get(p)
  if (!paper.project) paper.setup([1, 1])
  const shape = new paper.CompoundPath({ pathData: p.d, insert: false })
  const amount = (p.character ?? 0.5) * 2 * p.strength
  const step = Math.max(1.5, shape.length / 8192)
  let d = ''
  for (const path of shape.children) {
    path.flatten(0.18)
    const points = path.segments
    if (points.length < 2) continue
    for (let i = 0; i < points.length; i++) {
      const a = points[i].point
      const b = points[(i + 1) % points.length].point
      const count = Math.max(1, Math.ceil(a.getDistance(b) / step))
      for (let j = 0; j < count; j++) {
        const x = a.x + (b.x - a.x) * (j / count)
        const y = a.y + (b.y - a.y) * (j / count)
        const u = x + amount * washFlow(x, y)
        const v = y + amount * washFlow(x + 173, y + 97)
        d += (i || j ? 'L' : 'M') + u.toFixed(2) + ' ' + v.toFixed(2)
      }
    }
    d += 'Z'
  }
  const paint = { ...p, d: d || p.d }
  washes.set(p, paint)
  return paint
}

// The medium travels with its shape. The board is anchored to the page,
// even for rotated artwork and patches that are stored in local space.
function mediumLayers(p, board, transform) {
  const strength = p.strength
  const tile = mediumTile(p.medium, p.character)
  const matrix = new DOMMatrix().rotate(p.grainAngle ?? 0).scale(p.grainScale ?? 1)
  const wash = p.medium === 'wetwash'
  const layers = [{ tile, strength, matrix }]
  if (p.touches?.length) {
    const { x, y, w, h } = p.bounds
    const blocks = brushedTiles(tile, p, matrix)
    if (blocks.length) {
      // Substitute the affected pieces of pigment, never paint over them.
      layers[0].clip =
        `M${x - 256} ${y - 256}h${w + 512}v${h + 512}h-${w + 512}Z` + blocks.map((b) => b.rect).join('')
      for (const { canvas, rect } of blocks) layers.push({ tile: canvas, strength, clip: rect })
    }
  }
  const gaps = media[p.medium].paperGaps ? layers.splice(0) : null
  const response = boardResponse(board, p.medium)
  if (response)
    layers.push({
      tile: boardTile(board),
      strength: Math.min(1, strength * response),
      matrix: new DOMMatrix(transform).inverse().scale(board.scale),
    })
  if (wash) layers.push({ tile: mediumTile('watercolor', 0.85), matrix, strength })
  if (!p.stroke && (wash || p.medium === 'watercolor' || p.medium === 'ink')) {
    const ink = p.medium === 'ink'
    for (const width of ink ? [5, 1.5] : wash ? [6, 2.5, 1.25] : [10, 4, 1.5])
      layers.push({
        color: ink ? '#111622' : '#332044',
        width,
        strength: strength * (wash ? 0.23 : (p.character ?? 0.5) * (ink ? 0.44 : 0.24)),
      })
  }
  return { layers, gaps }
}

const none = Object.freeze([])
export function paintLayers(p, board, transform, geometry, texture) {
  const medium = p.medium && p.medium !== 'plain' && p.strength
  if (!medium && !hasLook(p) && !hasLook(board)) return none
  const { layers, gaps } = medium ? mediumLayers(p, board, transform) : { layers: [] }
  // Keep the gaps in a grain pen. Its color still takes both palettes.
  if (!texture || p.gradient || p.stroke) {
    addLook(layers, p, p, geometry)
    addLook(layers, board, p, geometry, transform)
  }
  if (gaps) {
    // Apply once over the entire coat including the expanded edge and bleed.
    const { x, y, w, h } = geometry.inkBounds
    const pad = Math.max(0, p.offset ?? 0) + 16
    const strength = 1 - (1 - p.strength) ** 3
    layers.push({ gaps, strength, x: x - pad, y: y - pad, w: w + pad * 2, h: h + pad * 2 })
  }
  return layers
}

const patterns = new WeakMap()
export function tilePattern(ctx, { tile, matrix }) {
  let pattern = patterns.get(tile)
  if (!pattern) {
    pattern = ctx.createPattern(tile, 'repeat')
    patterns.set(tile, pattern)
  }
  pattern.setTransform(matrix ?? new DOMMatrix())
  return pattern
}

export function drawBoard(ctx, board, scale = 1, left = 0, top = 0) {
  if (!board || board.kind === 'plain' || !board.strength) return
  ctx.save()
  ctx.resetTransform()
  ctx.globalAlpha = board.strength
  ctx.globalCompositeOperation = 'source-atop'
  const size = scale * board.scale
  ctx.fillStyle = tilePattern(ctx, {
    tile: boardTile(board),
    matrix: new DOMMatrix().translate(left, top).scale(size),
  })
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.restore()
}
