import paper from 'paper'
import { id, values, layer } from '../scene/model.js'
import { evaluate, paintPasses } from '../scene/object.js'
import { pickerHex } from '../scene/gradient.js'
import { cutMask, svgEdgeMask } from '../scene/cut-mask.js'
import { escape } from '../shared/escape.js'
import { grainPattern } from '../scene/pencil.js'
import { boardTile } from '../effects/tiles.js'
import { paintLayers, washPaint } from '../effects/paint.js'
import { applyLooks } from '../effects/looks.js'
import { styledBoard } from '../effects/materials.js'
import { lineStyle } from '../geometry/pen.js'
import { variableWidth } from '../geometry/pen-style.js'
import { visiblePaintLayers } from '../scene/hierarchy.js'
import { withoutWorkOnlyPhotos } from '../scene/photo-mode.js'

function svgGradient(key, start, { type, end, line, startAlpha = 1, endAlpha = 1 }) {
  const [x, y, a, b] = line
  const coordinates =
    type === 'radial' ? `cx="${x}" cy="${y}" r="${a}"` : `x1="${x}" y1="${y}" x2="${a}" y2="${b}"`
  const alpha = (v) => (v === 1 ? '' : ` stop-opacity="${v}"`)
  return `<${type}Gradient id="${key}" gradientUnits="userSpaceOnUse" ${coordinates}><stop offset="0" stop-color="${start}"${alpha(startAlpha)}/><stop offset="1" stop-color="${escape(end)}"${alpha(endAlpha)}/></${type}Gradient>`
}

export function exportSVG(doc) {
  const board = styledBoard(doc)
  const size = `width="${doc.width}" height="${doc.height}"`
  let defs = '',
    n = 0,
    mask
  const images = new Map(),
    patterns = new Map()
  function pattern(tile, matrix) {
    if (!images.has(tile)) {
      const key = 'surface' + ++n
      images.set(tile, key)
      defs += `<image id="${key}" width="${tile.width}" height="${tile.height}" href="${tile.toDataURL()}"/>`
    }
    const transform = matrix ? ` patternTransform="matrix(${values(matrix).join(' ')})"` : ''
    const image = images.get(tile)
    const id = image + transform
    if (!patterns.has(id)) {
      const key = 'grainTile' + ++n
      patterns.set(id, key)
      defs += `<pattern id="${key}" width="${tile.width}" height="${tile.height}" patternUnits="userSpaceOnUse"${transform}><use href="#${image}"/></pattern>`
    }
    return 'url(#' + patterns.get(id) + ')'
  }
  const groups = visiblePaintLayers(withoutWorkOnlyPhotos(doc).layers)
    .map((l, j, layers) => {
      let g = ''
      for (const i of l.items) {
        const { geometry, paints, transform: m, opacity, texture, ink } = evaluate(i)
        const pen = i.penStyle
        const transform = m ? ' transform="matrix(' + m.map(Number).join(' ') + ')"' : ''
        let body = i.raster
          ? `<image width="${i.rasterWidth}" height="${i.rasterHeight}" href="${escape(i.raster)}"/>`
          : ''
        for (const source of i.raster ? [] : paintPasses(paints)) {
          const p = applyLooks(washPaint(source), board)
          const effects = paintLayers(p, board, m, geometry, texture)
          const color = escape(p.color)
          const paintStyle = (value) =>
            p.stroke
              ? `fill="none" stroke="${value}" stroke-width="${+p.width}"`
              : `fill="${value}" fill-rule="${p.rule}"` +
                (p.offset > 0 ? ` stroke="${value}" stroke-width="${p.offset * 2}"` : '')
          let style = paintStyle(color)
          const fade = p.gradient?.startAlpha < 1 || p.gradient?.endAlpha < 1
          let gradientKey
          let d = p.d
          if (p.gradient) {
            gradientKey = 'gradient' + ++n
            defs += svgGradient(gradientKey, color, p.gradient)
            style = paintStyle(`url(#${gradientKey})`)
          } else if (
            pen?.aspect === 1 &&
            !variableWidth(pen) &&
            !texture &&
            !effects.length &&
            !p.medium &&
            !p.touches &&
            !p.offset &&
            !p.fade &&
            !i.patches?.length &&
            /[lLhHvVcCsSqQ]/.test(i.spine)
          ) {
            const { cap, join, dash } = lineStyle(pen, i.size)
            d = i.spine
            style =
              `fill="none" stroke="${color}" stroke-width="${i.size}" stroke-linecap="${cap}" stroke-linejoin="${join}"` +
              (dash ? ` stroke-dasharray="${dash.join(' ')}"` : '')
          } else if (texture && !p.stroke) {
            const signature = [color, texture, ink].join(':')
            if (!patterns.has(signature)) {
              const key = 'grain' + ++n
              patterns.set(signature, key)
              defs += grainPattern(key, color, texture, ink)
            }
            const key = patterns.get(signature)
            style = `fill="url(#${key})" fill-rule="${p.rule}"`
          }
          let mark = `<path d="${escape(d)}" ${style}/>`
          if (effects.length || (fade && p.offset > 0)) {
            let rim
            const overlay = effects
              .map(({ tile, matrix, strength, clip, width, color, line, stops, gaps }) => {
                if (gaps) return ''
                if (width) {
                  if (!rim) {
                    rim = 'rim' + ++n
                    defs += `<clipPath id="${rim}"><path d="${escape(d)}" clip-rule="${p.rule}"/></clipPath>`
                  }
                  return `<path clip-path="url(#${rim})" d="${escape(d)}" fill="none" stroke="${color}" stroke-width="${width}" opacity="${strength}"/>`
                }
                let fill
                if (stops) {
                  const key = 'shade' + ++n
                  const [x1, y1, x2, y2] = line
                  const bands = stops
                    .map(
                      ([offset, color, alpha]) =>
                        `<stop offset="${offset}" stop-color="${color}" stop-opacity="${alpha}"/>`,
                    )
                    .join('')
                  defs += `<linearGradient id="${key}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${bands}</linearGradient>`
                  fill = `url(#${key})`
                } else fill = pattern(tile, matrix)
                const path = `<path d="${escape(d)}" ${paintStyle(fill)} opacity="${strength}"/>`
                if (!clip) return path
                const key = 'brush' + ++n
                defs += `<clipPath id="${key}"><path d="${escape(clip)}" clip-rule="evenodd"/></clipPath>`
                return `<g clip-path="url(#${key})">${path}</g>`
              })
              .join('')
            if (fade) {
              n++
              // Apply alpha once across the union of fill and expanded stroke.
              // Using both as the mask would double the opacity where they overlap.
              let alpha = mark
              if (p.offset > 0) {
                const { x, y, w, h } = geometry.inkBounds
                const pad = p.offset + 1
                alpha = `<rect x="${x - pad}" y="${y - pad}" width="${w + 2 * pad}" height="${h + 2 * pad}" fill="url(#${gradientKey})"/>`
              }
              defs += `<mask id="fade${n}" style="mask-type:alpha">${alpha}</mask>`
              defs += svgGradient('opaque' + n, color, { ...p.gradient, startAlpha: 1, endAlpha: 1 })
              mark = `<g mask="url(#fade${n})"><path d="${escape(d)}" ${paintStyle('url(#opaque' + n + ')')}/>${overlay}</g>`
            } else mark += overlay
          }
          const reserve = effects.at(-1)
          if (reserve?.gaps) {
            const { x, y, w, h, strength, gaps } = reserve
            const box = `x="${x}" y="${y}" width="${w}" height="${h}"`
            const key = 'paper' + ++n
            let mask = `<rect ${box} fill="white"/>`
            for (const { tile, matrix, clip } of gaps) {
              const fill = pattern(tile, matrix)
              const rect = `<rect ${box} fill="${fill}" opacity="${strength}"/>`
              if (!clip) mask += rect
              else {
                const id = 'brush' + ++n
                defs += `<clipPath id="${id}"><path d="${escape(clip)}" clip-rule="evenodd"/></clipPath>`
                mask += `<g clip-path="url(#${id})">${rect}</g>`
              }
            }
            defs += `<mask id="${key}" maskUnits="userSpaceOnUse" ${box}>${mask}</mask>`
            mark = `<g mask="url(#${key})">${mark}</g>`
          }
          if (p.offset || p.fade) {
            const key = 'edge' + ++n
            defs += svgEdgeMask(key, p, geometry.inkBounds)
            mark = `<g mask="url(#${key})">${mark}</g>`
          }
          if (p.clip) {
            const key = 'paint' + ++n
            defs += `<clipPath id="${key}"><path d="${escape(p.clip.d)}" clip-rule="${p.clip.rule}"/></clipPath>`
            mark = `<g clip-path="url(#${key})">${mark}</g>`
          }
          body += p.coatOpacity < 1 ? `<g opacity="${p.coatOpacity}">${mark}</g>` : mark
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
        g = `<g mask="url(#${mask})">${g}</g>`
      } else if (layers[j + 1]?.clip) {
        mask = 'clip' + j
        defs += `<mask id="${mask}" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="0" y="0" ${size}><use href="#layer${j}"/></mask>`
      }
      return `<g data-name="${escape(l.name)}" opacity="${+l.opacity}" style="mix-blend-mode:${escape(l.blend)}"><g id="layer${j}">${g}</g></g>`
    })
    .join('')
  const surface =
    board && board.kind !== 'plain' && board.strength
      ? `<rect ${size} fill="${pattern(boardTile(board), new DOMMatrix().scale(board.scale))}" opacity="${board.strength}"/>`
      : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${doc.width} ${doc.height}" stroke-linecap="round" stroke-linejoin="round"><defs>${defs}</defs><rect ${size} fill="${escape(doc.bg)}"/>${groups}${surface}</svg>`
}
// Read only local two-stop references. Hydraw fits the gradient to each
// shape, so a linear gradient retains its direction through later edits.
function readGradient(root, fill) {
  const ref = /^url\(["']?#([^)"']+)["']?\)$/.exec(fill)
  if (!ref) return
  const gradient = root.ownerDocument.getElementById(ref[1])
  if (!['linearGradient', 'radialGradient'].includes(gradient?.localName)) return
  const stops = [...gradient.children].filter((node) => node.localName === 'stop')
  if (stops.length !== 2) return
  const colors = stops.map((node) => node.style.stopColor || node.getAttribute('stop-color') || 'black')
  if (!colors.every((color) => CSS.supports('color', color))) return
  const type = gradient.localName === 'radialGradient' ? 'radial' : 'linear'
  const coordinate = (key, fallback = 0) => {
    const value = gradient.getAttribute(key)
    if (!value) return fallback
    return parseFloat(value) / (value.endsWith('%') ? 100 : 1)
  }
  const dx = coordinate('x2', 1) - coordinate('x1')
  const dy = coordinate('y2') - coordinate('y1')
  const angle = type === 'radial' ? 0 : ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360
  if (!Number.isFinite(angle)) return
  return { fill: pickerHex(colors[0]), gradient: { type, angle, end: pickerHex(colors[1]) } }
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
      ...readGradient(root, attrs.fill),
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
