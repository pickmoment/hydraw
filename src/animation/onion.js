import { drawingAt } from './model.js'
import { createFrameRenderer } from '../scene/render.js'
import { pendingImages } from '../scene/raster.js'

const storageKey = 'hydraw-animation-onion'
export const maxDepth = 5
const depth = (n) => Number.isInteger(n) && n >= 0 && n <= maxDepth

export function onionSettings() {
  try {
    const { before, after, unit } = JSON.parse(localStorage.getItem(storageKey) || '{}')
    if (depth(before) && depth(after) && (before || after) && ['cel', 'frame'].includes(unit))
      return { before, after, unit }
  } catch {}
  return { before: 1, after: 1, unit: 'cel' }
}

export function saveOnionSettings(settings) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(settings))
  } catch {}
}

// Work in the same coordinates as the editable drawing. A held cel should
// neither obscure itself nor accumulate opacity over repeated exposures.
export function onionLayers(
  movie,
  row,
  index,
  { before, after, unit },
  at = (t) => drawingAt(movie.tracks[row], t, movie.base),
) {
  const track = movie.tracks[row]
  const active = at(index)
  const seen = new Set([active])
  const result = []
  function collect(step, limit, color) {
    let pos = 0
    if (unit === 'cel') {
      pos =
        step < 0 ? track.findLastIndex((c) => c.index < index) : track.findIndex((c) => c.index > index)
      if (track[pos] === active) pos += step
    }
    for (let n = 1; n <= limit; n++) {
      const t = index + step * n
      if (t < 0 || t >= movie.count) break
      const cel = unit === 'frame' ? at(t) : track[pos]
      pos += step
      if (!cel) break
      if (seen.has(cel)) continue
      seen.add(cel)
      if (cel.items.length) result.push({ cel, color, alpha: 0.28 * 0.68 ** (n - 1) })
    }
  }
  collect(-1, before, '#3377fa')
  collect(1, after, '#e34276')
  return result.sort((a, b) => a.alpha - b.alpha)
}

// Keep only the current window (at most 5 + 1 + 5 drawings). Immutable
// tracks change identity on edit, undo or retiming.
export function createOnionSampler() {
  let previous
  return (movie, row, index, settings) => {
    const { base, tracks } = movie
    const track = tracks[row]
    const reuse =
      previous?.track === track && previous.width === base.width && previous.height === base.height
    const frames = new Map()
    function at(t) {
      const cel = (reuse ? previous.frames.get(t) : undefined) ?? drawingAt(track, t, base)
      frames.set(t, cel)
      return cel
    }
    const passes = onionLayers(movie, row, index, settings, at)
    if (passes.length) passes.push({ cel: frames.get(index), alpha: 1 })
    previous = { track, width: base.width, height: base.height, frames }
    return passes
  }
}

// Keep the tint out of color picking and export. Reuse a single scratch
// canvas for every neighbor, compositing the nearest drawings last.
export function createGhostPainter(canvas) {
  let state, request
  return async function drawGhost(settings, movie, index, id) {
    const token = (request = Symbol())
    canvas.hidden = true
    if (!settings) {
      state = null
      return
    }
    const { base } = movie
    const row = base.layers.findIndex((l) => l.id === id)
    const layer = base.layers[row]
    if (!layer?.visible || !layer.opacity) return
    if (state?.id !== id)
      state = {
        id,
        sample: createOnionSampler(),
        tile: document.createElement('canvas'),
        render: createFrameRenderer(),
      }
    const { sample, tile, render } = state
    const passes = sample(movie, row, index, settings)
    if (!passes.length) return
    const layers = passes.map(({ cel }) => ({
      ...layer,
      clip: false,
      items: cel.items.some((i) => i.workOnly) ? cel.items.filter((i) => !i.workOnly) : cel.items,
    }))
    await Promise.all(layers.flatMap((l) => pendingImages(l.items)))
    if (token !== request || !canvas.isConnected) return
    const s = Math.min(1, 1600 / Math.max(base.width, base.height))
    const width = Math.round(base.width * s),
      height = Math.round(base.height * s)
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, width, height)
    ctx.globalCompositeOperation = 'source-over'
    const g = tile.getContext('2d')
    for (const [i, { color, alpha }] of passes.entries()) {
      if (!layers[i].items.length) continue
      render({ ...base, board: undefined, layers: [layers[i]] }, tile, { s, transparent: true })
      if (color) {
        g.save()
        g.globalCompositeOperation = 'source-in'
        g.fillStyle = color
        g.fillRect(0, 0, tile.width, tile.height)
        g.restore()
      } else ctx.globalCompositeOperation = 'destination-out'
      ctx.globalAlpha = alpha
      ctx.drawImage(tile, 0, 0)
      if (color) canvas.hidden = false
    }
  }
}
