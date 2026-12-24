import { matrix, values } from '../scene/index.js'
import { cutMask } from '../scene/cut-mask.js'
import { geometry } from '../scene/geometry.js'
import { deletionLimit, isNodeMode, nodeEdit } from '../scene/node-edit.js'
import { mid, dist } from './coordinates.js'
import { ballAxes, ballPath } from './balls.js'
import { curveGuide } from './bezier.js'
import { fillGuide } from './fill.js'
import { sketchGuide } from './sketch.js'
import { transformOverlay } from './smart-guides.js'
import { frame, selectedItems, oneGroup, corners as itemCorners } from '../scene/selection.js'
export function createGuides({ state: s, guide, art, selected }) {
  const view = s.view
  let handles = []
  const bar = document.querySelector('#selection')
  const nodeDelete = document.querySelector('#node-delete')
  const areaButton = document.querySelector('#zoom [data-action=fitSelection]')
  const curveBar = document.querySelector('#curve-actions')
  function overlay(space) {
    areaButton.setAttribute('aria-pressed', String(s.picking === 'area'))
    areaButton.title =
      s.tool === 'transform' && (s.ids.size || s.selectedDivider)
        ? '선택 영역 맞춤 (2)'
        : '선택 영역 맞춤 · 드래그로 지정 (2)'
    const px = 1 / view.s
    const { width, height } = s.doc
    const viewBox = `0 0 ${width} ${height}`
    if (guide.getAttribute('viewBox') !== viewBox) guide.setAttribute('viewBox', viewBox)
    handles = []
    let html = ''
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
    const i = selected()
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
    const items = s.tool === 'transform' && s.ids.size > 1 ? selectedItems(s) : []
    const multi = items.length > 1 ? items : null
    bar.hidden = !multi || !!s.marquee
    if (multi) {
      const grouped = oneGroup(multi, s)
      bar.querySelector('span').textContent = multi.length + '개 선택'
      bar.querySelector('[data-action=group]').hidden = grouped
      bar.querySelector('[data-action=ungroup]').hidden = !grouped
    }
    if (s.marquee) {
      const { a, b } = s.marquee
      html += `<rect x="${Math.min(a.x, b.x)}" y="${Math.min(a.y, b.y)}" width="${Math.abs(a.x - b.x)}" height="${Math.abs(a.y - b.y)}" stroke="#5362ee" stroke-width="${px}" fill="#5362ee1c"/>`
    }
    if (s.tool === 'transform' && (i?.d || multi)) {
      const m = matrix(i),
        map = (p) => m.transformPoint(p)
      if (multi || s.mode === 'move' || (s.mode === 'balls' && !i.balls)) {
        const corners = multi ? frame(multi) : itemCorners(i)
        // Leave a grip on a horizontal or vertical guide, even at low zoom.
        if (s.selectedDivider) {
          const padX = Math.max(0, 14 * px - (corners[2].x - corners[0].x) / 2)
          const padY = Math.max(0, 14 * px - (corners[2].y - corners[0].y) / 2)
          corners.forEach((p, k) => {
            p.x += k === 0 || k === 3 ? -padX : padX
            p.y += k < 2 ? -padY : padY
          })
        }
        if (multi) {
          bar.classList.toggle('lower', view.y + corners[0].y * view.s < 100)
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
        for (let k = 0; k < 4; k++) html += line(corners[k], corners[(k + 1) % 4])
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
        if (s.smartGuides !== false && s.transformGuide)
          html += transformOverlay(corners, s.transformGuide, px, s.doc)
      } else if (s.mode === 'balls') {
        if (s.ball && i.balls.includes(s.ball)) {
          const color = s.ball.subtract ? '#c52e4a' : '#4149e2'
          html += `<path data-ball="active" d="${ballPath(i, s.ball)}" transform="matrix(${values(m)})" fill="${color}" fill-opacity=".14" stroke="${color}" stroke-width="1.6" stroke-dasharray="5 3" vector-effect="non-scaling-stroke"/>`
        }
        i.balls.forEach((b, j) => {
          const { horizontal: h, vertical: v } = ballAxes(b)
          const ry = b.ry ?? b.r
          const c = map(b),
            edge = map({ x: b.x + h.x * b.r, y: b.y + h.y * b.r }),
            vertical = map({ x: b.x - v.x * ry, y: b.y - v.y * ry })
          handle(
            c,
            'ball',
            { j },
            s.ball === b ? 7 : 5,
            b.subtract ? '#ff9aa6' : s.ball === b ? '#5362ee' : 'white',
          )
          if (s.ball && s.ball !== b) return
          html += line(c, edge) + line(c, vertical)
          handle(edge, 'radius', { j }, 4, '#bac4ff')
          handle(vertical, 'height', { j }, 4, '#bac4ff')
        })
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
      }
    }
    if ((s.panel === 'sym' || s.picking === 'origin') && s.sym && !space && !s.hand) {
      const { x, y } = s.center
      html += `<g data-origin pointer-events="all" cursor="move" transform="translate(${x} ${y}) scale(${px})"><circle r="10" stroke="#5056e8" stroke-width="2" fill="white"/><path d="M-6 0H6M0 -6V6" stroke="#5056e8" stroke-width="2"/></g>`
    }
    guide.innerHTML = html
    art.style.setProperty(
      '--art-cursor',
      s.picking === 'area'
        ? 'zoom-in'
        : s.picking === 'origin' || s.picking === 'node'
          ? 'crosshair'
          : s.picking
            ? 'copy'
            : space || s.hand
              ? 'grab'
              : s.tool === 'transform'
                ? 'default'
                : s.tool === 'eraser' || s.tool === 'touch'
                  ? 'none'
                  : s.tool === 'text'
                    ? 'text'
                    : 'crosshair',
    )
  }

  return {
    overlay,
    get handles() {
      return handles
    },
  }
}
