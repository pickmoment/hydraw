import * as icons from './icon-set.js'
const paths = new Map()
export function icon(name, s = 20) {
  if (!paths.has(name)) {
    const content = icons[name]
      .map(
        ([tag, a]) =>
          `<${tag} ${Object.entries(a)
            .map(([k, v]) => k + '="' + v + '"')
            .join(' ')}/>`,
      )
      .join('')
    paths.set(name, content)
  }
  return `<svg class="i" width="${s}" height="${s}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">${paths.get(name)}</svg>`
}
const symbols = {
  transform: 'MousePointer2',
  pen: 'PenTool',
  wash: 'Paintbrush',
  sketch: 'PencilRuler',
  fill: 'PaintBucket',
  touch: 'Brush',
  text: 'Type',
  eraser: 'Eraser',
}
export const toolArt = (t, size = 21) => icon(symbols[t], size)
