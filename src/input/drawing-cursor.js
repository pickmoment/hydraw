import { drawModes, fillModes, fillScopes, fillBoundaries, tools } from '../ui/tool-labels.js'
import { exclusionReason } from '../scene/fill-reference.js'
import { penOutline } from '../geometry/pen.js'
import { penPresets } from '../geometry/pen-style.js'
import { grainPattern } from '../scene/pencil.js'
import { escape as esc } from '../shared/escape.js'
import { icon, toolArt } from '../ui/icons.js'
import { dividerRadius } from './sketch.js'

const pointerSize = 22

export function createDrawingCursor({ state, stage, art, coords, isDrawing, suspended }) {
  const cursor = stage.querySelector('#pen-cursor')
  const [tip, pointerIcon, label] = cursor.children
  const [name, detail, fillInfo] = label.children
  const [, boundary, , scope] = fillInfo.children
  const [defs, stamp, marker] = tip.children
  const [outline, ink] = stamp.children
  let pointer,
    lastTool,
    lastSize,
    lastStyle,
    lastZoom,
    lastColor,
    lastOpacity,
    lastGrain,
    pattern,
    bounds

  function show(visible, drawing = false) {
    if (cursor.hidden === visible) cursor.hidden = !visible
    art.classList.toggle('pen-cursor-visible', visible)
    stage.classList.toggle('pen-cursor-drawing', drawing)
    cursor.classList.toggle('drawing', drawing)
  }

  function clear() {
    pointer = null
    show(false)
  }

  function updateTool(tool, title, mode) {
    if (tool !== lastTool) {
      const pen = tool === 'pen'
      pointerIcon.innerHTML = pen ? icon('Pencil', pointerSize) : toolArt(tool, pointerSize)
      stamp.style.display = pen ? '' : 'none'
      marker.setAttribute('display', pen ? 'none' : 'inline')
      cursor.classList.toggle('brush', tool === 'touch')
      fillInfo.hidden = tool !== 'fill'
      lastTool = tool
    }
    if (name.textContent !== title) name.textContent = title
    if (detail.textContent !== mode) detail.textContent = mode
  }

  function updateFillInfo() {
    const { fillStyle, fillBoundary, fillReference } = state
    const coat = fillStyle.overpaint ? `덧칠 ${Math.round(fillStyle.coatOpacity * 100)}%` : '덮어칠하기'
    const edge = fillBoundary === 'both' ? '밑그림 + 그림' : fillBoundaries[fillBoundary]
    const edges = fillBoundary === 'sketch' ? edge : `${edge} · 틈새 ${state.gap} px`
    let source = fillScopes[fillReference.mode]
    if (fillReference.mode === 'custom') {
      const count = state.doc.layers.filter(
        (l) => fillReference.ids.has(l.id) && !exclusionReason(l),
      ).length
      source += ` ${count}개`
    }
    if (boundary.textContent !== edges) boundary.textContent = edges
    if (scope.textContent !== source) scope.textContent = source
    updateTool('fill', tools.fill, `${fillModes[fillStyle.type]} · ${coat}`)
  }

  function updateMarker(refresh) {
    if (state.tool === 'touch') {
      const size = state.touchSize * state.view.s
      if (refresh || lastTool !== 'touch') {
        cursor.style.setProperty('--brush-size', size + 'px')
        marker.setAttribute('r', 2)
        marker.setAttribute('stroke', 'white')
        marker.setAttribute('fill', '#273346')
        updateTool(
          'touch',
          tools.touch,
          `${state.touchSize} px · 강도 ${Math.round(state.touchStrength * 100)}%`,
        )
      }
      // Keep the icon close to the center when the footprint exceeds the viewport.
      return Math.min(size / Math.SQRT2 / 2, 90)
    }
    const fill = state.tool === 'fill'
    const erase = !fill && state.eraseDivider
    const tool = erase ? 'eraser' : state.tool
    const radius = fill ? 4 : erase ? dividerRadius : 3
    const color = fill ? state.color : erase ? '#3847e51a' : '#089bd9'
    if (lastTool !== tool) {
      marker.setAttribute('r', radius)
      marker.setAttribute('stroke', erase ? '#3847e5' : 'white')
    }
    if (marker.getAttribute('fill') !== color) marker.setAttribute('fill', color)
    if (!fill) updateTool(tool, tools.sketch, erase ? '선 지우기' : drawModes[state.dividerMode])
    else if (refresh || lastTool !== tool) updateFillInfo()
    return radius
  }

  function updatePen(zoom, drawing) {
    const pen = state.pen
    const style = pen.penStyle
    updateTool('pen', penPresets[pen.tip].label, `${pen.size} px`)
    if (pen.size !== lastSize || style !== lastStyle) {
      const d = penOutline({ ...pen, spine: 'M0 0' })
      outline.setAttribute('d', d)
      ink.setAttribute('d', d)
      bounds = ink.getBBox()
      lastSize = pen.size
      lastStyle = style
    }
    if (zoom !== lastZoom) {
      stamp.setAttribute('transform', `scale(${zoom})`)
      lastZoom = zoom
    }
    if (state.color !== lastColor || style.grain !== lastGrain) {
      defs.innerHTML = style.grain ? grainPattern('pen-cursor-grain', esc(state.color), style.grain) : ''
      pattern = defs.firstElementChild
      ink.setAttribute('fill', pattern ? 'url(#pen-cursor-grain)' : state.color)
      lastColor = state.color
      lastGrain = style.grain
    }
    if (pen.opacity !== lastOpacity) {
      ink.setAttribute('fill-opacity', pen.opacity)
      lastOpacity = pen.opacity
    }
    if (pattern && !drawing) {
      const p = coords(pointer)
      pattern.setAttribute('patternTransform', `translate(${-p.x} ${-p.y})`)
    }
    return bounds
  }

  function update(checkTarget = true) {
    const pen = state.tool === 'pen'
    if (
      !pointer ||
      (!pen && !state.sketching && state.tool !== 'fill' && state.tool !== 'touch') ||
      (state.tracing && state.traceStyle !== 'assist') ||
      suspended()
    ) {
      show(false)
      return
    }
    const { clientX: x, clientY: y } = pointer
    const drawing = isDrawing()
    if (!drawing && checkTarget && document.elementFromPoint(x, y) !== art) return clear()

    const zoom = state.view.s
    // Recheck the reference layers on entry and settings changes, not every pointer move.
    const refresh = checkTarget || cursor.hidden
    show(true, drawing)
    const box = pen ? updatePen(zoom, drawing) : null
    const dx = (pen ? (box.width * zoom) / 2 : updateMarker(refresh)) + 5
    const dy = pen ? Math.max(-box.y, box.y + box.height) * zoom + 5 : dx
    const labelX = Math.max(14, dx)
    const labelY = Math.max(14, dy)
    const labelWidth = label.offsetWidth
    const labelLeft = x + labelX + labelWidth > state.view.right
    const labelAbove = y + labelY + label.offsetHeight > state.view.bottom
    const iconAbove = y - dy - pointerSize > stage.offsetTop
    const roomLeft = x - dx - pointerSize > 0
    const roomRight = x + dx + pointerSize < state.view.right
    const iconLeft = roomLeft && (!roomRight || (iconAbove === labelAbove && !labelLeft))
    const sx = iconLeft ? -1 : 1
    const sy = iconAbove ? -1 : 1
    // The pencil asset points to (2, 22) in its 24px view box.
    const nib = pointerSize / 12
    pointerIcon.style.transform = pen
      ? `translate(${sx * dx}px, ${sy * dy}px) scale(${sx}, ${-sy}) translate(${-nib}px, ${nib - pointerSize}px)`
      : `translate(${iconLeft ? -dx - pointerSize : dx}px, ${iconAbove ? -dy - pointerSize : dy}px)`
    const shareCorner = iconLeft === labelLeft && iconAbove === labelAbove
    const offsetX = labelLeft ? Math.min(labelX, x - labelWidth - 4) : labelX
    cursor.style.setProperty('--pen-label-x', `${offsetX}px`)
    cursor.style.setProperty('--pen-label-y', `${labelY + (shareCorner ? pointerSize : 0)}px`)
    cursor.style.transform = `translate(${x}px, ${y}px)`
    cursor.classList.toggle('left', labelLeft)
    cursor.classList.toggle('above', labelAbove)
  }

  function track(e) {
    if (e.pointerType === 'touch') return clear()
    pointer = { clientX: e.clientX, clientY: e.clientY }
    update(false)
  }

  function move(e) {
    if (!isDrawing() && (e.target !== art || e.buttons)) return clear()
    track(e)
  }

  function start(e) {
    if (isDrawing()) track(e)
    else clear()
  }

  function resume(e) {
    if (document.elementFromPoint(e.clientX, e.clientY) === art) track(e)
    else clear()
  }

  art.addEventListener('pointerenter', move)
  art.addEventListener('pointerleave', () => {
    if (!isDrawing()) clear()
  })
  stage.addEventListener('pointermove', move)
  stage.addEventListener('pointercancel', clear)
  window.addEventListener('blur', clear)
  return { update, start, resume }
}
