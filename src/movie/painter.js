import { render } from '../scene/index.js'
import { drawView } from '../scene/canvas.js'

import { evaluate } from '../scene/object.js'
import { drawBoard } from '../effects/paint.js'
import { styledBoard } from '../effects/materials.js'

function evenPixels(px) {
  return Math.max(2, Math.round(px / 2) * 2)
}

export function movieSize(final, longestEdge) {
  const { width: finalWidth, height: finalHeight } = final
  const outputScale = longestEdge / Math.max(finalWidth, finalHeight)
  return { width: evenPixels(finalWidth * outputScale), height: evenPixels(finalHeight * outputScale) }
}

export function painter(canvas, final, longestEdge) {
  Object.assign(canvas, movieSize(final, longestEdge))
  const ctx = canvas.getContext('2d')
  const surfaces = new Map()
  let previousWidth, previousHeight, clippedCanvas, finishedCanvas

  return ({ doc, finished }) => {
    const { width, height } = canvas
    const { width: sourceWidth, height: sourceHeight } = doc
    const scale = Math.min(width / sourceWidth, height / sourceHeight)
    const frameWidth = Math.max(1, Math.round(sourceWidth * scale)),
      frameHeight = Math.max(1, Math.round(sourceHeight * scale))
    const left = Math.floor((width - frameWidth) / 2),
      top = Math.floor((height - frameHeight) / 2)

    ctx.fillStyle = '#f3f5fa'
    ctx.fillRect(0, 0, width, height)
    if (finished) {
      if (!finishedCanvas) {
        finishedCanvas = document.createElement('canvas')
        render(doc, finishedCanvas, { s: scale })
      }
      ctx.drawImage(finishedCanvas, left, top)
      return
    }
    if (doc.layers.some((layer) => layer.clip)) {
      clippedCanvas ??= document.createElement('canvas')
      render(doc, clippedCanvas, { s: scale })
      ctx.drawImage(clippedCanvas, left, top)
      return
    }

    if (sourceWidth !== previousWidth || sourceHeight !== previousHeight) {
      surfaces.clear()
      previousWidth = sourceWidth
      previousHeight = sourceHeight
    }
    ctx.fillStyle = doc.bg
    ctx.fillRect(left, top, frameWidth, frameHeight)
    const active = new Set()
    const board = styledBoard(doc)
    for (const layer of doc.layers) {
      if (!layer.visible || !layer.opacity || !layer.items.length) continue
      active.add(layer.id)
      let current = surfaces.get(layer.id)
      if (!current) {
        const backing = document.createElement('canvas')
        backing.width = frameWidth
        backing.height = frameHeight
        const layerCtx = backing.getContext('2d')
        layerCtx.setTransform(frameWidth / sourceWidth, 0, 0, frameHeight / sourceHeight, 0, 0)
        current = { backing, ctx: layerCtx, items: [] }
        surfaces.set(layer.id, current)
      }
      const views = layer.items.map(evaluate)
      const append =
        current.board === doc.board &&
        current.look === doc.look &&
        current.lookStrength === doc.lookStrength &&
        current.items.every((view, index) => view === views[index])
      const start = append ? current.items.length : 0
      if (!append) current.ctx.clearRect(0, 0, sourceWidth, sourceHeight)
      for (let i = start; i < views.length; i++) drawView(current.ctx, views[i], views[i].paints, board)
      current.board = doc.board
      current.look = doc.look
      current.lookStrength = doc.lookStrength
      current.items = views
      ctx.save()
      ctx.globalAlpha = layer.opacity
      ctx.globalCompositeOperation = layer.blend === 'normal' ? 'source-over' : layer.blend
      ctx.drawImage(current.backing, left, top)
      ctx.restore()
    }
    ctx.save()
    ctx.beginPath()
    ctx.rect(left, top, frameWidth, frameHeight)
    ctx.clip()
    drawBoard(ctx, doc.board, scale, left, top)
    ctx.restore()
    for (const id of surfaces.keys()) {
      if (!active.has(id)) surfaces.delete(id)
    }
  }
}
