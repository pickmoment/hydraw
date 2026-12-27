import { matrix, values } from '../scene/index.js'
import { paintFaces } from '../scene/selected-paint.js'
import { isPen } from '../scene/source.js'
import { cutMask } from '../scene/cut-mask.js'
import { geometry } from '../scene/geometry.js'
import { deletionLimit, isNodeMode, nodeEdit } from '../scene/node-edit.js'
import { mid, dist } from './coordinates.js'
import { curveGuide } from './bezier.js'
import { fillGuide } from './fill.js'
import { sketchGuide } from './sketch.js'
import { perspectiveGuide } from './perspective.js'
import { nodeOverlay, transformOverlay } from './smart-guides.js'
import { frame, selectedItems, objectSelection, corners as itemCorners } from '../scene/selection.js'
import { canWarp, createWarp } from '../scene/warp.js'

// Keep the eight targets apart on thin lines, including rotated pen strokes.
function warpCorners(items, px) {
  const single = items.length === 1 ? items[0] : null
  const corners = single ? itemCorners(single) : frame(items)
  const { a, b, c, d } = matrix(single)
  const padX = Math.max(0, 16 * px - dist(corners[0], corners[1]) / 2) / Math.hypot(a, b)
  const padY = Math.max(0, 16 * px - dist(corners[0], corners[3]) / 2) / Math.hypot(c, d)
  return corners.map((p, k) => {
    const x = k === 0 || k === 3 ? -padX : padX
    const y = k < 2 ? -padY : padY
    return { x: p.x + a * x + c * y, y: p.y + b * x + d * y }
  })
}

function warpOverlay(warp, px, handles) {
  const { point, offsets } = warp
  const corners = [point(0, 0), point(1, 0), point(1, 1), point(0, 1)]
  const edges = [point(0.5, 0), point(1, 0.5), point(0.5, 1), point(0, 0.5)]
  const pos = (p) => p.x + ' ' + p.y
  // A line of constant u or v is quadratic. Pass through the actual
  // midpoint of the deformed edge, not the Bézier control point.
  const curve = (a, b, m) =>
    'Q' + (2 * m.x - (a.x + b.x) / 2) + ' ' + (2 * m.y - (a.y + b.y) / 2) + ' ' + pos(b)
  let border = 'M' + pos(corners[0])
  let grid = ''
  for (let k = 0; k < 4; k++) {
    border += curve(corners[k], corners[(k + 1) % 4], edges[k])
  }
  for (const t of [1 / 3, 2 / 3]) {
    grid += 'M' + pos(point(t, 0)) + curve(point(t, 0), point(t, 1), point(t, 0.5))
    grid += 'M' + pos(point(0, t)) + curve(point(0, t), point(1, t), point(0.5, t))
  }
  let html = `<g stroke="#8544db" stroke-width="${1.6 * px}" fill="none">
    <path data-warp-frame d="${border}Z"/>
    <path d="${grid}" stroke-width="${px}" stroke-dasharray="${4 * px} ${3 * px}" opacity=".8"/>`
  for (const [index, p] of corners.concat(edges).entries()) {
    handles.push({ p, t: 'warp', warp, index, origin: offsets[index] })
    html +=
      index < 4
        ? `<rect data-handle="warp" x="${p.x - 5.5 * px}" y="${p.y - 5.5 * px}" width="${11 * px}" height="${11 * px}" rx="${2 * px}" stroke="white" fill="#8544db"/>`
        : `<circle data-handle="warp" cx="${p.x}" cy="${p.y}" r="${5 * px}" fill="white"/>`
  }
  return html + '</g>'
}

export function createGuides({ state: s, guide, art, selected }) {
  const view = s.view
  let handles = []
  let lastOverlay
  let moveFrame
  let warp
  function handleAt(p, pointerType) {
    let closest
    let radius = (pointerType === 'touch' ? 17 : 10) / view.s
    for (const handle of handles) {
      const distance = dist(handle.p, p)
      if (distance < radius) {
        closest = handle
        radius = distance
      }
    }
    // Preserve a move target at the center even when corner hit areas overlap.
    if (closest?.t === 'scale' && dist(mid(closest.p, closest.base), p) < radius && insideFrame(p))
      return
    return closest
  }

  // Use the displayed corners, including rotation and the padded bounds of thin guides.
  function insideFrame(p) {
    return moveFrame && (moveFrame.isPointInFill(p) || moveFrame.isPointInStroke(p))
  }

  function hover(p, shift) {
    if (warp) {
      art.style.setProperty('--art-cursor', handleAt(p) ? 'grab' : 'default')
      return
    }
    if (!moveFrame) return
    const move = !shift && insideFrame(p) && !handleAt(p)
    art.style.setProperty('--art-cursor', move ? 'move' : 'default')
  }
  const bar = document.querySelector('#selection')
  const nodeDelete = document.querySelector('#node-delete')
  const areaButton = document.querySelector('#zoom [data-action=fitSelection]')
  const curveBar = document.querySelector('#curve-actions')
  function overlay(space) {
    areaButton.setAttribute('aria-pressed', String(s.picking === 'area'))
    areaButton.title =
      s.editingSelection ||
      s.faceSelection?.size ||
      (s.tool === 'transform' && (s.ids.size || s.dividerSelection.length))
        ? '선택 영역 맞춤 (2)'
        : '선택 영역 맞춤 · 드래그로 지정 (2)'
    const px = 1 / view.s
    const { width, height } = s.doc
    const viewBox = `0 0 ${width} ${height}`
    if (guide.getAttribute('viewBox') !== viewBox) guide.setAttribute('viewBox', viewBox)
    handles = []
    let html = perspectiveGuide(s, px)
    const line = (a, b, dash = '') =>
      `<path d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="#6372fc" stroke-width="${1.4 * px}" stroke-dasharray="${dash}" fill="none"/>`
    const handle = (p, t, meta = {}, r = 5, fill = 'white') => {
      handles.push({ p, t, ...meta })
      html += `<circle data-handle="${t}" ${meta.active ? 'data-selected="true"' : ''} cx="${p.x}" cy="${p.y}" r="${r * px}" stroke="#5362ee" stroke-width="${1.6 * px}" fill="${fill}"/>`
    }
    if (s.sym) {
      const center = s.center
      const reach = (p, v, extent) => (Math.abs(v) < 1e-10 ? Infinity : (v > 0 ? extent - p : -p) / v)
      const n = s.rays
      for (let j = 0; j < n; j++) {
        const a = (j * Math.PI * 2) / n + (s.symAngle * Math.PI) / 180,
          dx = Math.sin(a),
          dy = -Math.cos(a),
          k = Math.min(reach(center.x, dx, width), reach(center.y, dy, height))
        html += line(center, { x: center.x + dx * k, y: center.y + dy * k }, 6 * px + ' ' + 6 * px)
      }
    }
    const i = s.tool === 'transform' ? selected() : null
    if (s.showDividers || s.dividerDraft) html += sketchGuide(s, px)
    if (s.tool === 'fill') html += fillGuide(s, px)
    curveBar.hidden = !s.curve
    if (s.curve) {
      curveBar.querySelector('[data-action=curveFinish]').disabled = s.curve.nodes.length < 2
      html += curveGuide(s, px)
    }
    nodeDelete.hidden = true
    if (s.mode === 'cuts' && !i?.cuts?.[s.cutIndex]) s.mode = 'move'
    if (!isNodeMode(s.mode) || !i) s.nodeEdit = null
    if (!s.nodeEdit && s.picking === 'node') s.picking = false
    const guides = s.tool === 'transform' && s.dividerSelection.length > 0
    const selection = s.tool === 'transform' && s.ids.size > 1 ? objectSelection(s) : null
    const items = guides ? s.dividerSelection : selection?.items
    const multi = items?.length > 1 ? items : null
    if (s.mode === 'warp' && !canWarp(items ?? (i ? [i] : []))) s.mode = 'move'
    if (s.mode !== 'warp') warp = null
    const warping = s.mode === 'warp'
    const singleShape = !!i && !guides && s.mode === 'move' && !s.picking && !s.hand
    // A tapped guide starts in node mode. Until a node is picked, actions target the whole line.
    bar.hidden =
      !!s.marquee ||
      (warping
        ? !!(s.picking || s.hand)
        : guides
          ? !!(s.picking || s.hand || s.nodeEdit?.selected.size)
          : !multi && !singleShape)
    if (!bar.hidden) {
      const grouped = !!multi && selection?.count === 1
      bar.classList.toggle('single', singleShape)
      bar.classList.toggle('guides', guides && !warping)
      bar.classList.toggle('warping', warping)
      bar.querySelector('span').textContent = warping
        ? '뒤틀기'
        : (guides ? '밑그림 선 ' : '') + (multi?.length ?? 1) + '개 선택'
      bar.querySelector('[data-action="panel:tool"]').hidden = !guides
      bar.querySelector('[data-action=selectionOrder]').hidden = !singleShape
      bar.querySelector('[data-action=group]').hidden = singleShape || guides || grouped
      bar.querySelector('[data-action=ungroup]').hidden = !grouped
    }
    if (s.faceSelection || s.editingSelection) {
      const outlines =
        s.faceSelection || ['fill', 'touch'].includes(s.tool)
          ? paintFaces(s)
          : selectedItems(s)
              .filter((item) => s.tool !== 'pen' || isPen(item))
              .map((item) => ({ item, source: item }))
      const pathData = (d) => d.replace(/[^a-zA-Z0-9+,. eE\s-]/g, '')
      for (const [n, { item, source }] of outlines.entries()) {
        const clip = 'selected-clip-' + n
        html += '<g data-selected-paint transform="matrix(' + values(matrix(item)) + ')">'
        if (item !== source)
          html +=
            '<clipPath id="' +
            clip +
            '"><path d="' +
            pathData(item.d) +
            '" clip-rule="' +
            (item.rule === 'evenodd' ? 'evenodd' : 'nonzero') +
            '"/></clipPath>'
        html +=
          '<path d="' +
          pathData(source.d) +
          '" ' +
          (item === source ? '' : 'clip-path="url(#' + clip + ')"') +
          ' stroke="#5362ee" stroke-width="1.5" vector-effect="non-scaling-stroke" stroke-dasharray="5 3" fill="none"/></g>'
      }
    }
    if (s.marquee?.polygon) {
      html +=
        '<polygon points="' +
        s.marquee.polygon.map((p) => p.x + ',' + p.y).join(' ') +
        '" stroke="#5362ee" stroke-width="' +
        px +
        '" fill="#5362ee1c"/>'
    } else if (s.marquee) {
      const { a, b } = s.marquee
      html += `<rect x="${Math.min(a.x, b.x)}" y="${Math.min(a.y, b.y)}" width="${Math.abs(a.x - b.x)}" height="${Math.abs(a.y - b.y)}" stroke="#5362ee" stroke-width="${px}" fill="#5362ee1c"/>`
    }
    if (s.tool === 'transform' && (i?.d || multi)) {
      const m = matrix(i),
        map = (p) => m.transformPoint(p)
      if (warping) {
        const targets = multi || [i]
        if (!warp?.matches(targets)) warp = createWarp(targets, warpCorners(targets, px))
        if (warp) html += warpOverlay(warp, px, handles)
        bar.classList.toggle(
          'lower',
          handles.some(({ p }) => view.y + p.y * view.s < 120),
        )
      } else if (multi || s.mode === 'move') {
        const corners = multi ? frame(multi) : itemCorners(i)
        // Leave a grip on a horizontal or vertical guide, even at low zoom.
        if (s.dividerSelection.length) {
          const padX = Math.max(0, 14 * px - (corners[2].x - corners[0].x) / 2)
          const padY = Math.max(0, 14 * px - (corners[2].y - corners[0].y) / 2)
          corners.forEach((p, k) => {
            p.x += k === 0 || k === 3 ? -padX : padX
            p.y += k < 2 ? -padY : padY
          })
        }
        bar.classList.toggle('lower', view.y + Math.min(...corners.map((p) => p.y)) * view.s < 120)
        if (multi) {
          if (!s.dividerSelection.length)
            for (const [index, member] of multi.entries()) {
              const transform = ` transform="matrix(${values(matrix(member))})"`
              const outline = `<path d="${member.d.replace(/[^a-zA-Z0-9+,. eE\s-]/g, '')}"${transform} stroke="#5362ee90" stroke-width="1" vector-effect="non-scaling-stroke" fill="none"/>`
              const shape = geometry(member)
              if (shape.cuts.length) {
                const key = 'guide-cut-' + index
                html += cutMask(shape, s.doc, key, transform) + `<g mask="url(#${key})">${outline}</g>`
              } else html += outline
            }
        }
        const points = corners.map((p) => `${p.x},${p.y}`).join(' ')
        html += `<polygon data-move-frame points="${points}" stroke="#6372fc" stroke-width="${1.4 * px}" fill="none"/>`
        const top = mid(corners[0], corners[1]),
          c = mid(corners[0], corners[2]),
          len = dist(top, c) || 1
        const rot = {
          x: top.x + ((top.x - c.x) / len) * 27 * px,
          y: top.y + ((top.y - c.y) / len) * 27 * px,
        }
        html += line(top, rot)
        corners.forEach((p, k) => handle(p, 'scale', { base: corners[(k + 2) % 4] }))
        handle(rot, 'rotate', { base: c }, 5, '#5362ee')
        if (s.smartGuides !== false && s.transformGuide?.pointer)
          html += transformOverlay(corners, s.transformGuide, px, s.doc)
      } else {
        const edit = nodeEdit(s, i)
        if (edit.selected.size && !s.picking) {
          nodeDelete.hidden = false
          nodeDelete.disabled = !!deletionLimit(edit)
        }
        const outline =
          s.mode === 'cuts'
            ? 'data-cut-outline stroke="#ae3f67" stroke-dasharray="5 3" fill="#ae3f6722" fill-rule="evenodd"'
            : 'stroke="#5362ee" fill="none"'
        if (!s.selectedDivider)
          html += `<path d="${edit.d.replace(/[^a-zA-Z0-9+,. eE\s-]/g, '')}" transform="matrix(${values(m)})" ${outline} stroke-width="1.2" vector-effect="non-scaling-stroke"/>`
        if (s.smartGuides !== false && s.transformGuide?.edit === edit)
          html += nodeOverlay(Array.from(edit.selected, map), s.transformGuide.targets, px)
        const active = []
        for (const c of edit.contours)
          for (const n of c.nodes) {
            const p = map(n)
            const chosen = edit.selected.has(n)
            if (s.allHandles || chosen)
              for (const side of ['in', 'out']) {
                const q = map({ x: n[side + 'X'], y: n[side + 'Y'] })
                if (dist(p, q) > 3 * px) {
                  html += line(p, q)
                  handle(q, 'tangent', { n, side }, 3.5, '#b8c0ff')
                }
              }
            if (chosen) active.push(n)
            else handle(p, 'node', { n }, 4)
          }
        for (const n of active) {
          const p = map(n)
          html += `<circle cx="${p.x}" cy="${p.y}" r="${7 * px}" stroke="white" stroke-width="${2 * px}" fill="none"/>`
          handle(p, 'node', { n, active: true }, 5, '#3847e5')
        }
        if (guides)
          bar.classList.toggle(
            'lower',
            handles.some(({ p }) => view.y + p.y * view.s < 120),
          )
      }
    }
    if ((s.panel === 'sym' || s.picking === 'origin') && s.sym && !space && !s.hand) {
      const { x, y } = s.center
      html += `<g data-origin pointer-events="all" cursor="move" transform="translate(${x} ${y}) scale(${px})"><circle r="10" stroke="#5056e8" stroke-width="2" fill="white"/><path d="M-6 0H6M0 -6V6" stroke="#5056e8" stroke-width="2"/></g>`
    }
    if (s.dividerSnapPoint && s.showDividers && !space && !s.hand) {
      const { x, y } = s.dividerSnapPoint
      html += `<circle data-divider-snap="" cx="${x}" cy="${y}" r="${px * 8}" fill="#16bd9633" stroke="#00886b" stroke-width="${px * 2}"/>`
    }
    if (s.partPreview && !space && !s.hand) html += s.partPreview
    if (html !== lastOverlay) {
      lastOverlay = html
      guide.innerHTML = html
      moveFrame = guide.querySelector('[data-move-frame]')
    }
    art.style.setProperty(
      '--art-cursor',
      s.picking === 'area'
        ? 'zoom-in'
        : s.picking === 'origin' ||
            s.picking === 'node' ||
            s.picking === 'dividers' ||
            s.picking === 'lasso' ||
            s.picking === 'vanishing'
          ? 'crosshair'
          : s.picking
            ? 'copy'
            : space || s.hand
              ? 'grab'
              : s.tool === 'transform' || s.editingProperties
                ? 'default'
                : s.tool === 'eraser' && s.eraseMode === 'stroke'
                  ? 'none'
                  : s.tool === 'text'
                    ? 'text'
                    : 'crosshair',
    )
  }

  return {
    overlay,
    handleAt,
    insideFrame,
    hover,
    get handles() {
      return handles
    },
  }
}
