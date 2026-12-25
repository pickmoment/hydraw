import paper from 'paper'
import { isPen } from './source.js'

function drawableContours(d, m) {
  const path = new paper.CompoundPath({ pathData: d, insert: false })
  if (m) path.transform(new paper.Matrix(m))
  return path.children.filter(
    ({ bounds: { x, y, width, height } }) =>
      (width || height) && [x, y, width, height].every(Number.isFinite),
  )
}

export function penDividers(items) {
  return items
    .filter(isPen)
    .flatMap(({ spine, m }) => drawableContours(spine, m).map((path) => path.pathData))
}

export function captureSketchElement(dividers) {
  const paths = dividers.flatMap((d) => drawableContours(d))
  if (!paths.length) return null
  const bounds = paths.slice(1).reduce((box, path) => box.unite(path.bounds), paths[0].bounds)
  const size = { width: Math.max(1, bounds.width), height: Math.max(1, bounds.height) }
  // Center even a purely horizontal or vertical line inside the saved bounds.
  const offset = new paper.Point(size.width / 2, size.height / 2).subtract(bounds.center)
  return {
    size,
    dividers: paths.map((path) => {
      path.translate(offset)
      return path.pathData
    }),
  }
}
