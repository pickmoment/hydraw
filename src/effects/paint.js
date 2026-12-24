import { boardTile, mediumTile } from './tiles.js'
import { boardResponse } from './materials.js'
import { brushedTiles } from './touch.js'

// The medium travels with its shape. The board is anchored to the page,
// even for rotated artwork and patches that are stored in local space.
export function paintLayers(p, board, transform) {
  const strength = p.strength
  const tile = mediumTile(p.medium)
  const layers = [{ tile, strength }]
  if (p.touches?.length) {
    const { x, y, w, h } = p.bounds
    const blocks = brushedTiles(tile, p)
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
