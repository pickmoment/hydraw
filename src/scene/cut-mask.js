import { escape } from '../shared/escape.js'
import { edgeBands } from '../effects/edges.js'

export function svgEdgeMask(key, paint, bounds) {
  const shape = paint.stroke && paint.clip ? paint.clip : paint
  const { outer, inner } = edgeBands(paint)
  const bands = (list, color) =>
    list
      .map(
        ({ width, opacity }) =>
          `<use href="#${key}Path" fill="none" stroke="${color}" stroke-width="${width}" opacity="${opacity}"/>`,
      )
      .join('')
  if (paint.stroke && !paint.clip) {
    const { x, y, w, h } = bounds
    return `<path id="${key}Path" d="${escape(shape.d)}"/><mask id="${key}" maskUnits="userSpaceOnUse" x="${x - 1}" y="${y - 1}" width="${w + 2}" height="${h + 2}">${bands(outer, 'white')}</mask>`
  }
  return (
    `<path id="${key}Path" d="${escape(shape.d)}" fill-rule="${shape.rule}" clip-rule="${shape.rule}"/>` +
    `<clipPath id="${key}Clip"><use href="#${key}Path"/></clipPath>` +
    `<mask id="${key}" x="-100%" y="-100%" width="300%" height="300%" stroke-linecap="round" stroke-linejoin="round">${bands(outer, 'white')}<use href="#${key}Path" fill="white"/><g clip-path="url(#${key}Clip)">${bands(inner, 'black')}</g></mask>`
  )
}

// Keep guide paths and exported artwork clipped to the same vector cuts.
// Use canvas units for the mask so zero-width and zero-height strokes work.
export function cutMask(item, doc, key, transform) {
  const size = `width="${doc.width}" height="${doc.height}"`
  let paths = item.hardCuts
    .map((d) => `<path d="${escape(d)}" fill="black" fill-rule="evenodd"/>`)
    .join('')
  let defs = ''
  for (const [index, cut] of item.softCuts.entries()) {
    const id = key + 'fade' + index
    const opacity = 1 - cut.remaining
    if (cut.fade) {
      defs += svgEdgeMask(id, cut)
      paths += `<use href="#${id}Path" fill="black" opacity="${opacity}" mask="url(#${id})"/>`
    } else paths += `<path d="${escape(cut.d)}" fill="black" fill-rule="evenodd" opacity="${opacity}"/>`
  }
  return (
    (defs ? `<defs>${defs}</defs>` : '') +
    `<mask id="${key}" maskUnits="userSpaceOnUse" x="0" y="0" ${size}><rect ${size} fill="white"/><g${transform}>${paths}</g></mask>`
  )
}
