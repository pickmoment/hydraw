import { bounds, matrix, values } from '../scene/index.js'
import { editablePath, nodesPath } from '../geometry/index.js'
import { mid, dist } from './coordinates.js'
export function createGuides({ state: s, guide, art, selected }) {
  const view = s.view
  let handles = [],
    nodeData,
    nodeKey
  function overlay(space) {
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
      html += `<circle cx="${p.x}" cy="${p.y}" r="${r * px}" stroke="#5362ee" stroke-width="${1.6 * px}" fill="${fill}"/>`
    }
    if (s.sym !== 'none') {
      const center = { x: width / 2, y: height / 2 }
      const n = s.sym === 'mirror' ? 1 : s.rays
      for (let j = 0; j < n; j++) {
        const a = (j * Math.PI * 2) / n,
          dx = Math.sin(a),
          dy = Math.cos(a),
          k = Math.min(center.x / Math.abs(dx), center.y / Math.abs(dy))
        html += line(
          n === 1 ? { x: center.x, y: 0 } : center,
          { x: center.x + dx * k, y: center.y + dy * k },
          6 * px + ' ' + 6 * px,
        )
      }
    }
    const i = selected()
    if (s.tool === 'transform' && i?.d) {
      const m = matrix(i),
        map = (p) => m.transformPoint(p)
      if (s.mode === 'move' || (s.mode === 'balls' && !i.balls)) {
        const { x, y, w, h } = bounds(i),
          corners = [
            [x, y],
            [x + w, y],
            [x + w, y + h],
            [x, y + h],
          ].map(([x, y]) => map({ x, y }))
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
      } else if (s.mode === 'balls') {
        i.balls.forEach((b, j) => {
          const c = map(b),
            edge = map({ x: b.x + b.r, y: b.y }),
            vertical = map({ x: b.x, y: b.y - (b.ry ?? b.r) })
          html += line(c, edge) + line(c, vertical)
          handle(c, 'ball', { j }, 6, b.subtract ? '#ffa6af' : 'white')
          handle(edge, 'radius', { j }, 4, '#bac4ff')
          handle(vertical, 'height', { j }, 4, '#bac4ff')
        })
      } else {
        const key = i.id + s.mode + i.d
        if (!nodeData || key !== nodeKey) {
          nodeData = editablePath(i.d, s.mode === 'pro')
          nodeKey = key
        }
        html += `<path d="${i.d.replace(/[^a-zA-Z0-9+,. eE\s-]/g, '')}" transform="matrix(${values(m)})" stroke="#5362ee" stroke-width="1.2" vector-effect="non-scaling-stroke" fill="none"/>`
        for (const c of nodeData)
          for (const n of c.nodes) {
            const p = map(n)
            if (s.mode === 'pro')
              for (const side of ['in', 'out']) {
                const q = map({ x: n[side + 'X'], y: n[side + 'Y'] })
                if (dist(p, q) > 3 * px) {
                  html += line(p, q)
                  handle(q, 'tangent', { n, side }, 3.5, '#b8c0ff')
                }
              }
            handle(p, 'node', { n }, s.mode === 'pro' ? 4 : 6)
          }
      }
    }
    guide.innerHTML = html
    art.style.cursor = s.picking
      ? 'copy'
      : space
        ? 'grab'
        : s.tool === 'transform'
          ? 'default'
          : s.tool === 'eraser'
            ? 'none'
            : 'crosshair'
  }

  return {
    overlay,
    get handles() {
      return handles
    },
    reset() {
      nodeKey = null
    },
    applyNodes(i) {
      i.d = nodesPath(nodeData)
      nodeKey = i.id + s.mode + i.d
    },
  }
}
