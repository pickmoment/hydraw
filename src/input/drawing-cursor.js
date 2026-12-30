import {
  sketchModeLabel,
  fillModes,
  fillScopes,
  fillBoundaries,
  tools,
  brushName,
  studioDetail,
} from '../ui/tool-labels.js'
import { resolveFillReference } from '../scene/fill-reference.js'
import { looks, media } from '../effects/materials.js'
import { pickerHex } from '../scene/gradient.js'
import { penOutline } from '../geometry/pen.js'
import { penPresets } from '../geometry/pen-style.js'
import { grainPattern, inkTexture } from '../scene/pencil.js'
import { escape as esc } from '../shared/escape.js'
import { icon, toolArt } from '../ui/icons.js'
import { dividerRadius } from './sketch.js'
import { createTouchCursor } from './touch-cursor.js'
import { setBrushCursor } from './brush-cursor.js'

const pointerSize = 22
const percent = (opacity) => Math.round(opacity * 100) + '%'

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text
}

function status(element, text) {
  element.hidden = !text
  setText(element, text)
}

function fitTooltip(x, y, dx, dy, width, height, area, paper, placement) {
  const clamp = (v, min, max) => Math.max(min, Math.min(v, max))
  let best
  for (const above of [false, true]) {
    const top = above ? y - dy - height : y + dy
    for (const left of [false, true]) {
      const start = left ? x - dx - width : x + dx
      const u = clamp(start, area.left + 4, area.right - width - 4)
      const v = clamp(top, area.top + 4, area.bottom - height - 4)
      const coveredWidth = Math.max(0, Math.min(u + width, paper.right) - Math.max(u, paper.left))
      const coveredHeight = Math.max(0, Math.min(v + height, paper.bottom) - Math.max(v, paper.top))
      const displaced = Math.abs(start - u) + Math.abs(top - v)
      const preferred = placement === 'above' ? above : placement === 'below' ? !above : true
      const score =
        displaced * 2 + (coveredWidth * coveredHeight) / (width * height) + (preferred ? 0 : 2)
      if (!best || score < best.score) best = { u, v, left, above, score }
    }
  }
  return best
}

export function createDrawingCursor({ state, stage, art, coords, isDrawing, suspended, navigating }) {
  const cursor = stage.querySelector('#pen-cursor')
  const rail = stage.querySelector('#rail')
  const [tip, pointerIcon, label] = cursor.children
  const [name, detail, fillInfo] = label.children
  const field = (key) => fillInfo.querySelector(`[data-fill-${key}]`)
  const boundary = field('boundary')
  const scope = field('scope')
  const colors = field('colors')
  const destination = field('destination')
  const material = field('medium')
  const look = field('look')
  const options = field('options')
  const context = field('context')
  const warning = field('warning')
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
    lastInk,
    pattern,
    bounds,
    paper,
    area,
    fillWarning = '',
    fillContext = '',
    autoTimer,
    autoDetail = true

  function show(visible, drawing = false) {
    if (cursor.hidden === visible) cursor.hidden = !visible
    art.classList.toggle('pen-cursor-visible', visible)
    stage.classList.toggle('pen-cursor-drawing', drawing)
    cursor.classList.toggle('drawing', drawing)
  }

  function clear() {
    pointer = null
    clearTimeout(autoTimer)
    autoDetail = true
    show(false)
  }

  function updateTool(tool, title, mode) {
    if (tool !== lastTool) {
      const pen = tool === 'pen'
      pointerIcon.innerHTML = pen ? icon('Pencil', pointerSize) : toolArt(tool, pointerSize)
      stamp.style.display = pen ? '' : 'none'
      marker.setAttribute('display', pen ? 'none' : 'inline')
      cursor.classList.toggle('brush', tool === 'touch' || tool === 'wash')
      fillInfo.hidden = tool !== 'fill'
      if (tool !== 'fill') {
        label.hidden = false
        delete cursor.dataset.fillDisplay
      }
      lastTool = tool
    }
    if (name.textContent !== title) name.textContent = title
    if (detail.textContent !== mode) detail.textContent = mode
  }

  const touch = createTouchCursor({ state, stage, navigating, fillSettings })

  function fillSettings() {
    const { fillStyle, fillBoundary, fillReference, currentLayer } = state
    const coat = fillStyle.overpaint ? `덧칠 ${percent(fillStyle.coatOpacity)}` : '덮어칠하기'
    const edge = fillBoundary === 'both' ? '밑그림 + 그림' : fillBoundaries[fillBoundary]
    const edges = fillBoundary === 'sketch' ? edge : `${edge} · 틈새 ${state.gap} px`
    const { references, warning: referenceWarning } = resolveFillReference(
      state.doc,
      currentLayer,
      fillReference,
      fillBoundary,
    )
    let source = fillScopes[fillReference.mode]
    if (fillReference.mode === 'custom') source += ` ${references.length}개`
    const medium = media[fillStyle.medium]?.name ?? media.plain.name
    const faceLook = looks[fillStyle.look]?.name ?? looks.plain.name
    const docLook = looks[state.doc.look]?.name
    const face =
      fillStyle.look && fillStyle.look !== 'plain'
        ? `${faceLook} ${percent(fillStyle.lookStrength)}`
        : faceLook
    const appearance =
      docLook && state.doc.look !== 'plain'
        ? `${face} · 전체 ${docLook} ${percent(state.doc.lookStrength ?? 0.5)}`
        : face
    const solid = fillStyle.type === 'solid'
    const warning =
      state.fillPick === 'copy'
        ? ''
        : currentLayer.locked
          ? '채색 대상이 잠겨 있어요.'
          : !currentLayer.visible
            ? '채색 대상이 숨겨져 있어요.'
            : currentLayer.opacity <= 0
              ? '채색 대상의 불투명도가 0%예요.'
              : (!state.fillPick && referenceWarning) ||
                (!solid && !fillStyle.startAlpha && !fillStyle.endAlpha
                  ? '두 색의 불투명도가 0%예요.'
                  : '')
    return {
      edges,
      source,
      coat,
      warning,
      appearance,
      showLook: fillStyle.look !== 'plain' || !!docLook,
      medium: fillStyle.medium === 'plain' ? medium : `${medium} ${percent(fillStyle.strength)}`,
    }
  }

  function updateFillInfo() {
    const { fillStyle, currentLayer } = state
    const info = fillSettings()
    setText(boundary, info.edges)
    setText(scope, info.source)
    setText(destination, currentLayer.name)
    setText(material, info.medium)
    look.hidden = look.previousElementSibling.hidden = !info.showLook
    setText(look, info.appearance)
    const swatch = (color, alpha) => {
      const hex = pickerHex(color)
      return `<span><i style="background-color:${hex};opacity:${alpha}"></i>${hex.toUpperCase()} ${percent(alpha)}</span>`
    }
    const solid = fillStyle.type === 'solid'
    colors.innerHTML =
      swatch(state.color, solid ? 1 : fillStyle.startAlpha) +
      (solid ? '' : swatch(fillStyle.end, fillStyle.endAlpha))
    fillContext =
      state.fillPick === 'edit'
        ? '편집할 면 선택'
        : state.fillPick === 'copy'
          ? '스타일을 복사할 면 선택'
          : state.fillFace
            ? '면 편집 중'
            : !solid
              ? '드래그해 그라데이션 지정'
              : ''
    status(
      options,
      [
        state.sym && `대칭 ${state.rays}개`,
        fillStyle.protectLines && '선화 보호',
        fillStyle.offset && `확장 ${fillStyle.offset} px`,
        fillStyle.fade && `경계 ${fillStyle.fade} px → ${percent(fillStyle.edgeAlpha)}`,
      ]
        .filter(Boolean)
        .join(' · '),
    )
    fillWarning = info.warning
    updateTool('fill', tools.fill, `${fillModes[fillStyle.type]} · ${info.coat}`)
  }

  function updateMarker(refresh) {
    if (state.tool === 'wash') {
      const { size, color, tip, water } = state.wash
      const diameter = size * state.view.s
      if (refresh || lastTool !== 'wash') {
        setBrushCursor(cursor, state, diameter)
        marker.setAttribute('r', 3)
        marker.setAttribute('stroke', 'white')
        marker.setAttribute('fill', tip === 'water' ? '#67bed9' : tip === 'tissue' ? '#888' : color)
        updateTool(
          'wash',
          brushName(state.wash),
          size + ' px · ' + studioDetail[state.wash.medium] + ' ' + percent(water),
        )
      }
      return Math.min(diameter / Math.SQRT2 / 2, 90)
    }
    if (state.tool === 'touch') {
      const size = state.touchSize * state.view.s
      if (refresh || lastTool !== 'touch') {
        setBrushCursor(cursor, state, size)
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
    const erase = !fill && (state.eraseDivider || state.quickErase)
    const tool = erase ? 'eraser' : state.tool
    const radius = fill ? 4 : erase ? dividerRadius : 3
    const color = fill ? state.color : erase ? '#3847e51a' : '#089bd9'
    if (lastTool !== tool) {
      marker.setAttribute('r', radius)
      marker.setAttribute('stroke', erase ? '#3847e5' : 'white')
    }
    if (marker.getAttribute('fill') !== color) marker.setAttribute('fill', color)
    if (!fill) updateTool(tool, tools.sketch, erase ? '선 지우기' : sketchModeLabel(state))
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
    const pooled = inkTexture(pen)
    if (state.color !== lastColor || style.grain !== lastGrain || pooled !== lastInk) {
      defs.innerHTML = style.grain
        ? grainPattern('pen-cursor-grain', esc(state.color), style.grain, pooled)
        : ''
      pattern = defs.firstElementChild
      ink.setAttribute('fill', pattern ? 'url(#pen-cursor-grain)' : state.color)
      lastColor = state.color
      lastGrain = style.grain
      lastInk = pooled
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
    if (checkTarget) touch.update()
    const pen = state.tool === 'pen'
    if (
      !pointer ||
      state.editingProperties ||
      (!pen && !state.sketching && !['fill', 'touch', 'wash'].includes(state.tool)) ||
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
    const fill = state.tool === 'fill'
    if (fill && (refresh || !area)) {
      paper = art.getBoundingClientRect()
      area = {
        left: rail.offsetWidth,
        right: state.view.right,
        top: stage.offsetTop,
        bottom: state.view.bottom,
      }
      cursor.style.setProperty('--fill-cursor-opacity', (state.fillCursorOpacity ?? 100) / 100)
      cursor.style.setProperty('--fill-cursor-font', (state.fillCursorFont ?? 100) / 100)
      cursor.style.setProperty(
        '--fill-cursor-width',
        Math.max(80, (area.right - area.left) / 2 - 24) + 'px',
      )
    }
    if (fill) {
      const choice = state.fillCursor ?? 'detail'
      const room = area.right - area.left >= 540 && area.bottom - area.top >= 400
      const display = choice === 'auto' ? (room && autoDetail ? 'detail' : 'compact') : choice
      if (cursor.dataset.fillDisplay !== display) cursor.dataset.fillDisplay = display
      label.hidden = display === 'minimal'
    }
    const box = pen ? updatePen(zoom, drawing) : null
    const dx = (pen ? (box.width * zoom) / 2 : updateMarker(refresh)) + 5
    const dy = pen ? Math.max(-box.y, box.y + box.height) * zoom + 5 : dx
    if (fill) {
      const under = state.fillStyle.preview && state.fillPreview?.under
      status(context, [fillContext, under && `기존 ${under}`].filter(Boolean).join(' · '))
      status(warning, (state.fillStyle.preview && state.fillPreview?.warning) || fillWarning)
    }
    const labelX = Math.max(14, dx)
    const labelY = Math.max(14, dy)
    const labelWidth = label.offsetWidth
    const labelHeight = label.offsetHeight
    const placed =
      fill && labelWidth && labelHeight
        ? fitTooltip(
            x,
            y,
            labelX,
            labelY,
            labelWidth,
            labelHeight,
            area,
            paper,
            state.fillCursorPlacement,
          )
        : null
    const labelLeft = placed?.left ?? x + labelX + labelWidth > state.view.right
    const labelAbove = placed?.above ?? y + labelY + labelHeight > state.view.bottom
    const roomAbove = y - dy - pointerSize > stage.offsetTop
    const roomBelow = y + dy + pointerSize < state.view.bottom
    const iconAbove = roomAbove && (!fill || !labelAbove || !roomBelow)
    const roomLeft = x - dx - pointerSize > (fill ? area.left : 0)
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
    if (placed && shareCorner) {
      const room = labelAbove ? placed.v - area.top : area.bottom - placed.v - labelHeight
      placed.v += sy * Math.min(pointerSize, Math.max(0, room - 4))
    }
    const placedX = placed?.left ? x - placed.u - labelWidth : placed?.u - x
    const placedY = placed?.above ? y - placed.v - labelHeight : placed?.v - y
    cursor.style.setProperty('--pen-label-x', `${placed ? placedX : offsetX}px`)
    cursor.style.setProperty(
      '--pen-label-y',
      `${placed ? placedY : labelY + (shareCorner ? pointerSize : 0)}px`,
    )
    cursor.style.transform = `translate(${x}px, ${y}px)`
    cursor.classList.toggle('left', labelLeft)
    cursor.classList.toggle('above', labelAbove)
  }

  function track(e) {
    if (e.pointerType === 'touch') return clear()
    if (state.tool === 'fill' && state.fillCursor === 'auto') {
      clearTimeout(autoTimer)
      autoDetail = false
      autoTimer = setTimeout(() => {
        autoDetail = true
        update()
      }, 450)
    }
    pointer = { clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType, buttons: e.buttons }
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
  function mousePosition() {
    if (pointer?.pointerType !== 'mouse' || pointer.buttons) return
    if (document.elementFromPoint(pointer.clientX, pointer.clientY) === art) return pointer
  }
  return { update, start, resume, touch, mousePosition }
}
