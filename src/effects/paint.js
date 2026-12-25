import { boardTile, mediumTile } from './tiles.js'
import { boardResponse, hasLook } from './materials.js'
import { addLook } from './looks.js'
import { brushedTiles } from './touch.js'

// The medium travels with its shape. The board is anchored to the page,
// even for rotated artwork and patches that are stored in local space.
function mediumLayers(p, board, transform) {
  const strength = p.strength
  const tile = mediumTile(p.medium, p.character)
  const matrix = new DOMMatrix().rotate(p.grainAngle ?? 0).scale(p.grainScale ?? 1)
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
  const response = boardResponse(board, p.medium)
  if (response)
    layers.push({
      tile: boardTile(board),
      strength: Math.min(1, strength * response),
      matrix: new DOMMatrix(transform).inverse().scale(board.scale),
    })
  if (!p.stroke && (p.medium === 'watercolor' || p.medium === 'ink')) {
    const ink = p.medium === 'ink'
    for (const width of ink ? [5, 1.5] : [10, 4, 1.5])
      layers.push({
        color: ink ? '#111622' : '#332044',
        width,
        strength: strength * (p.character ?? 0.5) * (ink ? 0.44 : 0.24),
      })
  }
  return layers
}

const none = Object.freeze([])
export function paintLayers(p, board, transform, geometry, texture) {
  const medium = p.medium && p.medium !== 'plain' && p.strength
  if (!medium && !hasLook(p) && !hasLook(board)) return none
  const layers = medium ? mediumLayers(p, board, transform) : []
  // Keep the gaps in a grain pen. Its color still takes both palettes.
  if (!texture || p.gradient || p.stroke) {
    addLook(layers, p, p, geometry)
    addLook(layers, board, p, geometry, transform)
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
