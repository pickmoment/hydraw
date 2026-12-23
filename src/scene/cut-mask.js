import { escape } from '../shared/escape.js'

// Keep guide paths and exported artwork clipped to the same vector cuts.
// Use canvas units for the mask so zero-width and zero-height strokes work.
export function cutMask(item, doc, key, transform) {
  const size = `width="${doc.width}" height="${doc.height}"`
  const paths = item.cuts
    .map((d) => `<path d="${escape(d)}" fill="black" fill-rule="evenodd"/>`)
    .join('')
  return `<mask id="${key}" maskUnits="userSpaceOnUse" x="0" y="0" ${size}><rect ${size} fill="white"/><g${transform}>${paths}</g></mask>`
}
