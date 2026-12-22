import { drawWithCanvas } from './canvas.js'
import { normalizedStyle, presets } from './settings.js'
import { drawWithWebGL } from './webgl.js'

const outputs = new Map()

function outputFor(width, height) {
  const key = `${width}x${height}`
  let canvas = outputs.get(key)
  if (canvas) {
    outputs.delete(key)
  } else {
    canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
  }
  outputs.set(key, canvas)
  if (outputs.size > 2) outputs.delete(outputs.keys().next().value)
  return canvas
}

/**
 * Composite bottom-to-top layers at their current resolution. The returned
 * canvas is reused by subsequent calls at the same size. Set background:false
 * on the first layer when rendering artwork over transparency.
 */
export function processArt(layers, style = {}, scale = 1) {
  const first = layers.find((entry) => entry.canvas)?.canvas
  const width = first?.width || 1
  const height = first?.height || 1
  const canvas = outputFor(width, height)
  const output = canvas.getContext('2d')
  const settings = normalizedStyle(style)
  const resolution = Number.isFinite(scale) && scale > 0 ? scale : 1
  const textured =
    settings.shade > 0 ||
    settings.highlight > 0 ||
    (settings.preset === presets.paper && (settings.grain > 0 || settings.depth > 0)) ||
    (settings.preset === presets.riso && (settings.grain > 0 || settings.offset > 0)) ||
    (settings.preset === presets.cut && settings.depth > 0)

  if (textured && drawWithWebGL(layers, settings, resolution, width, height, output)) return canvas
  drawWithCanvas(layers, settings, resolution, output, textured)
  return canvas
}
