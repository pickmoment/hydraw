import paper from 'paper'
import { captureSketchElement } from '../scene/sketch-elements.js'
import { characters } from './characters.js'
import { scenes } from './part-scenes.js'
import { world } from './world.js'

// Defer curve parsing until a part is shown or placed. All coordinates in an
// assembly describe centers and widths in the same square, independent of DPI.
const catalog = new Map()
function prepare(spec) {
  let shape
  function geometry() {
    if (shape) return shape
    if (!paper.project) paper.setup([1, 1])
    if (!spec.assembly) {
      shape = captureSketchElement(spec.dividers)
      if (!shape) throw Error('Empty part ' + spec.id)
      return shape
    }
    const paths = [],
      groups = []
    for (const { id, x, y, w, align = 0.5 } of spec.assembly) {
      const child = catalog.get(id)
      const scale = (w * 1000) / child.size.width
      const m = new paper.Matrix()
        .translate(x * 1000, y * 1000)
        .scale(scale)
        .translate(-child.size.width / 2, -child.size.height * align)
      const offset = paths.length
      for (const { source, indices } of child.groups)
        groups.push({ source, indices: indices.map((i) => offset + i) })
      for (const d of child.dividers)
        paths.push(new paper.Path({ pathData: d, insert: false }).getPathData(m, 8))
    }
    shape = { ...captureSketchElement(paths), groups }
    return shape
  }
  return {
    ...spec,
    get size() {
      return geometry().size
    },
    get dividers() {
      return geometry().dividers
    },
    get groups() {
      return geometry().groups ?? [{ source: spec.id, indices: this.dividers.map((_, i) => i) }]
    },
  }
}

export const parts = [...characters, ...world, ...scenes].map(prepare)
for (const part of parts) catalog.set(part.id, part)
export const findPart = (id) => catalog.get(id)
