import paper from 'paper'
import { id, values, layer } from '../scene/model.js'
import { evaluate } from '../scene/object.js'
import { cutMask } from '../scene/cut-mask.js'
import { escape } from '../shared/escape.js'
import { pencilTile } from '../scene/pencil.js'
import { lineStyle } from '../geometry/pen.js'

export function exportSVG(doc) {
  const size = `width="${doc.width}" height="${doc.height}"`
  let defs = '',
    n = 0,
    below = ''
  const groups = doc.layers
    .map((l, j) => {
      if (!l.visible || !l.opacity || !l.items.length || (l.clip && !below)) {
        below = ''
        return ''
      }
      let g = ''
      for (const i of l.items) {
        const { geometry, paints, transform: m, opacity, texture } = evaluate(i)
        const transform = m ? ' transform="matrix(' + m.map(Number).join(' ') + ')"' : ''
        let body = ''
        for (const p of paints) {
          const color = escape(p.color)
          let style = p.stroke
            ? `fill="none" stroke="${color}" stroke-width="${+p.width}"`
            : `fill="${color}" fill-rule="${p.rule}"`
          let d = p.d
          if (
            i.spine &&
            ['round', 'highlight', 'marker'].includes(i.tip) &&
            !i.patches?.length &&
            /[lLhHvVcCsSqQ]/.test(i.spine)
          ) {
            const { cap, join, dash } = lineStyle(i)
            d = i.spine
            style =
              `fill="none" stroke="${color}" stroke-width="${i.size}" stroke-linecap="${cap}" stroke-linejoin="${join}"` +
              (dash ? ` stroke-dasharray="${dash.join(' ')}"` : '')
          } else if (texture) {
            const key = 'grain' + ++n
            defs +=
              `<pattern id="${key}" width="32" height="32" patternUnits="userSpaceOnUse">` +
              pencilTile(texture)
                .map(({ d, alpha }) => `<path d="${d}" fill="${color}" opacity="${alpha}"/>`)
                .join('') +
              '</pattern>'
            style = `fill="url(#${key})" fill-rule="${p.rule}"`
          }
          let mark = `<path d="${escape(d)}" ${style}/>`
          if (p.clip) {
            const key = 'paint' + ++n
            defs += `<clipPath id="${key}"><path d="${escape(p.clip.d)}" clip-rule="${p.clip.rule}"/></clipPath>`
            mark = `<g clip-path="url(#${key})">${mark}</g>`
          }
          body += mark
        }
        if (transform) body = `<g${transform}>${body}</g>`
        if (opacity < 1) body = `<g opacity="${opacity}">${body}</g>`
        if (geometry.cuts.length) {
          defs += cutMask(geometry, doc, 'erase' + ++n, transform)
          body = `<g mask="url(#erase${n})">${body}</g>`
        }
        g += body
      }
      if (l.clip) {
        defs += `<mask id="clip${j}" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="0" y="0" ${size}><use href="#${below}"/></mask>`
        g = `<g mask="url(#clip${j})">${g}</g>`
      }
      below = 'layer' + j
      return `<g data-name="${escape(l.name)}" opacity="${+l.opacity}" style="mix-blend-mode:${escape(l.blend)}"><g id="${below}">${g}</g></g>`
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${doc.width} ${doc.height}" stroke-linecap="round" stroke-linejoin="round"><defs>${defs}</defs><rect ${size} fill="${escape(doc.bg)}"/>${groups}</svg>`
}
// Parse geometry in an isolated SVG document. No external resources are mounted.
export function readSVG(text, doc) {
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement
  if (root.localName !== 'svg') throw Error('SVG 형식을 확인해 주세요.')
  const v = root.viewBox.baseVal,
    w = v.width || parseFloat(root.getAttribute('width')) || doc.width,
    h = v.height || parseFloat(root.getAttribute('height')) || doc.height
  const s = Math.min(doc.width / w, doc.height / h)
  const initial = new DOMMatrix()
    .translate((doc.width - w * s) / 2, (doc.height - h * s) / 2)
    .scale(s)
    .translate(-v.x, -v.y)
  const items = []
  function walk(el, parent, props) {
    const tag = el.localName
    if (!['svg', 'g', 'circle', 'ellipse', 'rect', 'path', 'polygon', 'polyline', 'line'].includes(tag))
      return
    const m = parent.multiply(el.transform?.baseVal.consolidate()?.matrix || new DOMMatrix())
    const attrs = { ...props }
    for (const key of ['fill', 'stroke', 'stroke-width', 'fill-rule'])
      attrs[key] = el.style.getPropertyValue(key) || el.getAttribute(key) || props[key]
    if (tag === 'svg' || tag === 'g') {
      for (const child of el.children) walk(child, m, attrs)
      return
    }
    const clean = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const k of [
      'd',
      'points',
      'x',
      'y',
      'width',
      'height',
      'cx',
      'cy',
      'r',
      'rx',
      'ry',
      'x1',
      'y1',
      'x2',
      'y2',
    ])
      if (el.hasAttribute(k)) clean.setAttribute(k, el.getAttribute(k))
    const obj = paper.project.importSVG(clean, { insert: false, expandShapes: true })
    const d = obj?.pathData
    if (!d) return
    const paint = (v) => (CSS.supports('color', v) ? v : 'none')
    items.push({
      id: id(),
      d,
      fill: paint(attrs.fill),
      stroke: paint(attrs.stroke),
      width: parseFloat(attrs['stroke-width']) || 1,
      rule: attrs['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero',
      m: values(m),
    })
  }
  walk(root, initial, { fill: '#000000', stroke: 'none', 'stroke-width': 1 })
  if (!items.length) throw Error('지원하는 벡터 도형이 없어요.')
  return layer('가져온 SVG', 'custom', items)
}
