import { projector, lightDirection } from './project.js'
import { surface } from './surface.js'
import { visible, intersections, terminator } from './visibility.js'
import { shade } from './shade.js'
import { poseClay } from './pose.js'
import { escape } from '../shared/escape.js'
export { projectPoint, screenDelta, vanishingPoints } from './project.js'

// Reassemble clipped edge fragments into editable strokes. Keep branches
// separate, close loops and discard collinear interior mesh vertices.
function pathsFor(edges, minLength = 0.25) {
  const nodes = new Map()
  function node([x, y]) {
    const key = Math.round(x * 10000) + ',' + Math.round(y * 10000)
    if (!nodes.has(key)) nodes.set(key, { x, y, links: new Set() })
    return nodes.get(key)
  }
  for (const edge of edges) {
    const a = node(edge[0]),
      b = node(edge[1])
    if (a === b) continue
    a.links.add(b)
    b.links.add(a)
  }
  const ends = new Set([...nodes.values()].filter((n) => n.links.size !== 2))
  const paths = []
  for (const start of [...ends, ...nodes.values()]) {
    while (start.links.size) {
      const points = [start]
      let a = start,
        length = 0
      do {
        const b = a.links.values().next().value
        a.links.delete(b)
        b.links.delete(a)
        const dx = b.x - a.x,
          dy = b.y - a.y
        length += Math.hypot(dx, dy)
        const prev = points.at(-2)
        if (prev) {
          const u = a.x - prev.x,
            v = a.y - prev.y
          if (Math.abs(u * dy - v * dx) < 0.015 * Math.hypot(u + dx, v + dy) && u * dx + v * dy > 0)
            points.pop()
        }
        points.push(b)
        a = b
      } while (a !== start && !ends.has(a) && a.links.size)
      if (length < minLength) continue
      const closed = a === start
      if (closed) points.pop()
      const coords = points.map((p) => Number(p.x.toFixed(3)) + ' ' + Number(p.y.toFixed(3)))
      paths.push('M' + coords.join('L') + (closed ? 'Z' : ''))
    }
  }
  return paths
}

// A triangulated curved surface has tiny grazing folds at its silhouette.
// Trace the closed exterior first, then keep only distinct interior rims.
function innerRims(edges, outer) {
  return edges.filter(([a, b]) => {
    const x = (a[0] + b[0]) / 2,
      y = (a[1] + b[1]) / 2
    return !outer.some(([p, q]) => {
      if (
        x < Math.min(p[0], q[0]) - 1 ||
        x > Math.max(p[0], q[0]) + 1 ||
        y < Math.min(p[1], q[1]) - 1 ||
        y > Math.max(p[1], q[1]) + 1
      )
        return false
      const dx = q[0] - p[0],
        dy = q[1] - p[1]
      const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1)))
      return (x - p[0] - t * dx) ** 2 + (y - p[1] - t * dy) ** 2 < 0.64
    })
  })
}

export function renderSolid(scene, mode = 'volume', selectedIds = [], showMask = false) {
  const selected = new Set(selectedIds)
  const project = projector(scene.view)
  const light = (mode === 'volume' || mode === 'light') && lightDirection(scene.view)
  const xray = mode === 'xray',
    structure = mode === 'structure' || xray,
    outline = mode === 'outline'
  const centers = Object.create(null),
    bounds = Object.create(null)
  const unique = new Map()
  const items = scene.sculpt
    ? [{ type: 'clay', id: 'clay', position: [0, 0, 0], sculpt: poseClay(scene) }]
    : scene.items
  for (const [i, item] of items.entries()) {
    const { type, size, position, rotation, taper, thickness } = item
    const key = JSON.stringify([
      type,
      size,
      position,
      rotation,
      ['cone', 'box', 'sphere', 'pipe'].includes(type) ? taper : null,
      type === 'pipe' || type === 'torus' ? thickness : null,
    ])
    centers[item.id] = project(item.position).slice(0, 2)
    const ids = unique.get(key)?.ids ?? []
    ids.push(item.id)
    unique.set(key, { item, i, ids })
  }
  const bodies = [...unique.values()]
    .sort((a, b) => a.i - b.i)
    .map(({ item, i, ids }) => {
      const body = surface(item, project, light, structure, xray)
      const { left, right, top, bottom } = body
      for (const id of ids) bounds[id] = { left, right, top, bottom }
      body.order = i
      body.id = escape(item.id)
      return body
    })
  const paths = [],
    outer = []
  let guides = '',
    ink = ''
  for (const [i, body] of bodies.entries()) {
    const hidden = xray ? body.back : null
    const rims = visible(
      body.rims,
      body,
      bodies,
      outline || !!scene.sculpt,
      scene.sculpt ? null : hidden,
    )
    if (outline) {
      outer.push(...rims)
      if (!body.triangles.length && rims.length) {
        guides +=
          '<path stroke="transparent" stroke-width="5" data-solid-id="' +
          body.id +
          '" d="' +
          pathsFor(rims).join('') +
          '"/>'
      }
      continue
    }
    const edges = visible(body.lines, body, bodies, false, hidden)
    const seams = []
    for (let j = 0; j < i; j++) seams.push(...intersections(body, bodies[j], bodies))
    const color = selected.has(body.item.id) ? '#4f52d9' : '#39394a'
    const draw = (edges, style = '', minLength) => {
      const data = pathsFor(edges, minLength)
      if (!data.length) return ''
      paths.push(...data)
      return (
        '<path data-solid-id="' +
        body.id +
        '" stroke="' +
        color +
        '" ' +
        style +
        ' d="' +
        data.join('') +
        '"/>'
      )
    }
    ink += draw(rims) + draw(edges) + draw(seams)
    if (scene.sculpt)
      ink += draw(innerRims(visible(body.rims, body, bodies, false, hidden), rims), '', 2)
    if (mode === 'light') guides += draw(terminator(body, bodies), 'stroke-width="1" opacity=".74"')
    if (structure)
      guides += draw(visible(body.guides, body, bodies, false, hidden), 'stroke-width="1" opacity=".68"')
    if (xray) guides += draw(hidden, 'stroke-width="1" stroke-dasharray="4 4" opacity=".47"')
  }
  if (outline) {
    paths.push(...pathsFor(outer))
    ink = '<path stroke="#39394a" pointer-events="none" d="' + paths.join('') + '"/>'
  }
  const svg =
    shade(bodies, mode, selected, showMask) +
    '<g fill="none" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round">' +
    guides +
    ink +
    '</g>'
  return { svg, paths, centers, bounds, clay: scene.sculpt ? bodies[0] : undefined }
}
