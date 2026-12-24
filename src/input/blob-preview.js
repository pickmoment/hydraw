import { blobPath } from '../geometry/blob.js'
import { primitivePath } from '../geometry/primitive.js'
import { layerEditable } from '../scene/hierarchy.js'

// Show the next stamp, not a temporary edit to the layer. Only its position
// changes during hover, so tracing a drop or rounded square happens once.
export function createBlobPreview({ state, art, activeLayer, drawing, coords, suspended }) {
  const svg = document.querySelector('#blob-preview')
  const paths = svg.querySelectorAll('path')
  const positions = svg.querySelector('#blob-positions')
  let pointer, key, bounds

  function hide() {
    if (!svg.hasAttribute('hidden')) svg.setAttribute('hidden', '')
  }

  function update() {
    if (!pointer || state.tool !== 'blob' || suspended()) {
      return hide()
    }
    const p = coords(pointer)
    const { width, height } = state.doc
    if (p.x < 0 || p.y < 0 || p.x > width || p.y > height) return hide()
    const balls = drawing.blobBalls(p)
    if (svg.hasAttribute('hidden')) {
      const layer = activeLayer()
      if (!layerEditable(layer)) return
      const target = drawing.blobTarget(layer)
      const { blend, roundness } = target ?? state
      const { shape, r } = balls[0]
      const next = [shape, r, blend, roundness, state.primitive, state.sides].join(':')
      if (key !== next) {
        const d = state.primitive
          ? primitivePath(state.primitive, { x: 0, y: 0 }, r, r, state.sides)
          : blobPath([{ shape, r, x: 0, y: 0 }], blend, roundness)
        for (const path of paths) path.setAttribute('d', d)
        key = next
        bounds = null
      }
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
      const subtract = !state.primitive && state.sub
      svg.setAttribute('fill', subtract ? '#ed4964' : state.color)
      svg.classList.toggle('subtract', subtract)
      svg.removeAttribute('hidden')
    }
    if (positions.childElementCount !== balls.length) {
      positions.replaceChildren(
        ...balls.map(() => {
          const use = document.createElementNS(svg.namespaceURI, 'use')
          use.setAttribute('href', '#blob-stamp')
          return use
        }),
      )
    }
    balls.forEach(({ x, y, angle = 0 }, i) => {
      positions.children[i].setAttribute('transform', `translate(${x} ${y}) rotate(${angle})`)
    })
    if (!bounds) {
      const box = positions.firstElementChild.getBBox()
      if (box.width && box.height) bounds = box
    }
  }

  function clear() {
    pointer = null
    hide()
  }
  function hover(e) {
    if (e.pointerType === 'touch' || e.buttons) return clear()
    pointer = { clientX: e.clientX, clientY: e.clientY }
    update()
  }
  art.addEventListener('pointerenter', hover)
  art.addEventListener('pointermove', hover)
  art.addEventListener('pointerleave', clear)
  art.addEventListener('pointerdown', clear)
  window.addEventListener('blur', clear)
  return {
    refresh() {
      // The stationary pointer may have changed tool, layer or viewport.
      hide()
      update()
    },
    resume(e) {
      if (state.tool === 'blob' && document.elementFromPoint(e.clientX, e.clientY) === art) hover(e)
    },
    get bounds() {
      return bounds
    },
  }
}
