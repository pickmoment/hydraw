import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { sketches, motifs, patternTemplates, findSketch } from '../src/artwork/sketches.js'
import { dividerEdges } from '../src/geometry/dividers.js'

paper.setup([1200, 900])

// Count connected fill regions using the same four edge flags as the bucket.
// Ignore isolated subpixel fragments at the tips of stars and petals.
function areaCount(paths, width, height) {
  const edges = dividerEdges(paths, width, height, 0)
  const queue = new Int32Array(edges.length)
  let count = 0
  for (let start = 0; start < edges.length; start++) {
    if (edges[start] & 16) continue
    let tail = 0
    function visit(i) {
      if (!(edges[i] & 16)) {
        edges[i] |= 16
        queue[tail++] = i
      }
    }
    visit(start)
    for (let head = 0; head < tail; head++) {
      const i = queue[head]
      if (i % width && !(edges[i] & 1)) visit(i - 1)
      if (i % width !== width - 1 && !(edges[i] & 2)) visit(i + 1)
      if (i >= width && !(edges[i] & 4)) visit(i - width)
      if (i < edges.length - width && !(edges[i] & 8)) visit(i + width)
    }
    if (start > 0 && tail > 20) count++
  }
  return count
}

for (const sketch of [...motifs, ...sketches, ...[3, 4, 5, 7, 8, 9, 10].flatMap(patternTemplates)]) {
  test(sketch.id + ' has one fillable area per example contour at two scales', () => {
    assert.deepEqual(findSketch(sketch.id), sketch)
    for (const { fill } of sketch.example) assert.ok(sketch.palette.includes(fill))
    for (const scale of [1, 0.5]) {
      const paths = sketch.dividers.map((d) => {
        const path = new paper.Path({ pathData: d, insert: false })
        return path.scale(scale, new paper.Point(0, 0)).pathData
      })
      assert.equal(areaCount(paths, 1200 * scale, 900 * scale), sketch.example.length)
    }
  })
}
