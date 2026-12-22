import { blendModes, clamp, presets } from './settings.js'

let workCanvas
let maskCanvas
const tiles = new Map()
const patterns = new WeakMap()

function makeCanvas() {
  return document.createElement('canvas')
}

function fitCanvas(canvas, width, height) {
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  return canvas.getContext('2d')
}

function grainTile(kind) {
  if (tiles.has(kind)) return tiles.get(kind)
  const canvas = makeCanvas()
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  const tile = ctx.createImageData(canvas.width, canvas.height)
  let seed = 103711
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const random = seed / 4294967296
      const i = (y * canvas.width + x) * 4
      if (kind === 'ink') {
        const dot = x % 4 === 0 && (y + (x >> 2)) % 4 === 0
        tile.data[i + 3] = random > 0.92 ? 245 : dot ? 83 : 0
      } else {
        const low = 0.17 * Math.sin((x * Math.PI) / 8 + Math.sin((y * Math.PI) / 16))
        const value = random - 0.5 + low
        tile.data[i] = value > 0 ? 255 : 66
        tile.data[i + 1] = value > 0 ? 250 : 55
        tile.data[i + 2] = value > 0 ? 239 : 46
        tile.data[i + 3] = Math.abs(value) * 56
      }
    }
  }
  ctx.putImageData(tile, 0, 0)
  tiles.set(kind, canvas)
  return canvas
}

function paintGrain(ctx, kind, scale, strength, operation) {
  if (!strength) return
  let byKind = patterns.get(ctx)
  if (!byKind) {
    byKind = new Map()
    patterns.set(ctx, byKind)
  }
  let pattern = byKind.get(kind)
  if (!pattern) {
    pattern = ctx.createPattern(grainTile(kind), 'repeat')
    byKind.set(kind, pattern)
  }
  if (!pattern) return
  pattern.setTransform(new DOMMatrix([scale, 0, 0, scale, 0, 0]))
  ctx.save()
  ctx.globalCompositeOperation = operation
  ctx.globalAlpha = strength
  ctx.fillStyle = pattern
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.restore()
}

function tintMask(ctx, source, color, x = 0, y = 0) {
  const { width, height } = ctx.canvas
  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(source, x, y)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, width, height)
  ctx.globalCompositeOperation = 'source-over'
}

function innerEdge(destination, mask, source, color, alpha, x, y, blur) {
  if (!alpha) return
  tintMask(mask, source, color)
  mask.globalCompositeOperation = 'destination-out'
  if (blur > 0) mask.filter = `blur(${blur}px)`
  mask.drawImage(source, x, y)
  mask.filter = 'none'
  mask.globalCompositeOperation = 'source-over'
  destination.save()
  destination.globalAlpha = alpha
  destination.globalCompositeOperation = 'source-atop'
  destination.drawImage(mask.canvas, 0, 0)
  destination.restore()
}

export function drawWithCanvas(layers, style, scale, ctx, textured) {
  const { width, height } = ctx.canvas
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  let work
  let mask
  if (textured && layers.some((entry, index) => !(entry.background ?? index === 0))) {
    workCanvas ??= makeCanvas()
    maskCanvas ??= makeCanvas()
    work = fitCanvas(workCanvas, width, height)
    mask = fitCanvas(maskCanvas, width, height)
  }

  for (const [index, entry] of layers.entries()) {
    const alpha = clamp(entry.opacity, 1)
    if (!entry.canvas || !alpha) continue
    const background = entry.background ?? index === 0
    const blend = blendModes.includes(entry.blend) ? entry.blend : 'source-over'
    let source = entry.canvas
    if (!background && work) {
      work.clearRect(0, 0, width, height)
      work.drawImage(source, 0, 0)

      if (style.preset === presets.paper) {
        const distance = (0.6 + 2.0 * style.depth) * scale
        const tint = '#4a352d'
        innerEdge(work, mask, source, tint, style.depth * 0.18, distance, 0, 0.28 * scale)
        innerEdge(work, mask, source, tint, style.depth * 0.18, -distance, 0, 0.28 * scale)
        innerEdge(work, mask, source, tint, style.depth * 0.18, 0, distance, 0.28 * scale)
        innerEdge(work, mask, source, tint, style.depth * 0.18, 0, -distance, 0.28 * scale)
        paintGrain(work, 'paper', scale, style.grain, 'source-atop')
      }

      if (style.preset === presets.riso) {
        if (style.offset > 0) {
          const slip = (2 + style.offset * 8) * (index % 2 ? 1 : -0.75) * scale
          const ghost = index % 2 ? '#bf5063' : '#4c67a3'
          tintMask(mask, source, ghost, style.x * slip, style.y * slip)
          mask.globalCompositeOperation = 'destination-out'
          mask.drawImage(source, 0, 0)
          mask.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = alpha * style.offset * 0.29
          ctx.globalCompositeOperation = 'source-over'
          ctx.drawImage(mask.canvas, 0, 0)
        }
        paintGrain(work, 'ink', scale, style.grain * 0.32, 'destination-out')
      }

      const cut = style.preset === presets.cut ? style.depth : 0
      if (cut > 0) {
        const distance = (2 + 10 * style.offset) * cut * scale
        tintMask(mask, source, '#30241f')
        ctx.globalAlpha = alpha * cut * 0.47
        ctx.globalCompositeOperation = 'source-over'
        ctx.filter = `blur(${(0.7 + style.softness * 5.5) * cut * scale}px)`
        ctx.drawImage(mask.canvas, -style.x * distance, -style.y * distance)
        ctx.filter = 'none'
      }

      const shade = Math.max(style.shade, cut * 0.23)
      const highlight = Math.max(style.highlight, cut * 0.23)
      if (shade || highlight) {
        const distance = (1 + style.depth * 2.8 + style.softness * 2.2) * scale
        const blur = style.cel ? 0 : style.softness * distance
        innerEdge(
          work,
          mask,
          source,
          '#302022',
          shade * 0.58,
          style.x * distance,
          style.y * distance,
          blur,
        )
        innerEdge(
          work,
          mask,
          source,
          '#fffbf4',
          highlight * 0.62,
          -style.x * distance,
          -style.y * distance,
          blur,
        )
      }
      source = work.canvas
    }

    ctx.globalAlpha = alpha
    ctx.globalCompositeOperation = background ? 'source-over' : blend
    ctx.drawImage(source, 0, 0)
  }

  if (style.preset === presets.paper || style.preset === presets.riso) {
    paintGrain(ctx, 'paper', scale, style.grain * 0.5, 'source-atop')
  }
  ctx.restore()
}
