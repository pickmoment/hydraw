import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { findPart } from './personal-parts.js'
import { dividerEdges } from '../src/geometry/dividers.js'

import {
  layoutPart,
  materializePart,
  attachmentSites,
  guideBounds,
  combineGuides,
  flipGuides,
} from '../src/editor/part-layout.js'
import {
  appendGuides,
  removeGuides,
  copyParts,
  rewriteGuides,
  validParts,
} from '../src/scene/part-groups.js'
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

test('the paired eyes have two independently fillable regions at both sizes', () => {
  for (const scale of [1, 0.5]) {
    const shapes = materializePart(
      findPart('ch-dots'),
      layoutPart(findPart('ch-dots'), { scale }, doc, { x: 300, y: 300 }),
    )
    assert.equal(areaCount(shapes.dividers, 600, 600), 2)
  }
})

const doc = { width: 600, height: 600 }

test('eyes can snap to a resized face, be replaced in place and repeat as mirrored pairs', () => {
  const face = findPart('ch-egg'),
    eyes = findPart('ch-dots')
  const layer = materializePart(face, layoutPart(face, { scale: 1.25 }, doc, { x: 300, y: 300 }))
  const sites = attachmentSites(layer)
  const attached = layoutPart(eyes, {}, doc, { x: 290, y: 310 }, sites)
  assert.ok(attached.match)
  const insert = materializePart(eyes, attached)
  const i = appendGuides(layer, insert.dividers, insert.parts)
  const b = guideBounds(layer, i)
  assert.ok(Math.abs(b.center.x - 300) < 1e-5)
  assert.ok(Math.abs(b.width - eyes.size.width) < 1e-5)
  const off = layoutPart(eyes, { snap: false }, doc, { x: 290, y: 310 }, sites)
  assert.ok(!off.match)
  const pair = materializePart(
    face,
    layoutPart(face, { pair: true, spacing: 0.25 }, doc, { x: 300, y: 300 }),
  )
  const a = guideBounds(pair, [0]),
    c = guideBounds(pair, [1])
  assert.ok(Math.abs(c.left - a.right - a.width * 0.25) < 1e-5)
  assert.equal(pair.parts.length, 2)
  const before = pair.dividers.slice()
  flipGuides(pair, [0], 'x')
  assert.notEqual(pair.dividers[0], before[0])
  assert.equal(pair.dividers[1], before[1])
})

test('remapping preserves parts across cuts, copies and removals without overlapping indices', () => {
  const layer = { dividers: ['a', 'b', 'c', 'd'], parts: [{ source: 'abc', indices: [1, 3] }] }
  rewriteGuides(layer, new Map([[1, ['r', 's']]]))
  assert.deepEqual(layer.parts[0].indices, [1, 2, 4])
  assert.deepEqual(copyParts(layer, [4, 2, 1])[0].indices, [2, 1, 0])
  assert.deepEqual(copyParts(layer, [4, 2]), [])
  removeGuides(layer, [0, 1, 3])
  assert.deepEqual(layer.parts[0].indices, [0, 1])
  assert.ok(validParts(layer.parts, 2))
  assert.ok(!validParts([...layer.parts, ...layer.parts], 2))
  assert.ok(!validParts(layer.parts, 1))
})

test('a foreground part trims crossing strokes without adding mask edges; union removes interior edges', () => {
  const square = 'M20 20H40V40H20Z'
  const layer = { dividers: ['M0 30H100', square], parts: [{ source: 'custom', indices: [1] }] }
  assert.deepEqual(combineGuides(layer, [1], true), [2])
  assert.deepEqual(layer.dividers.slice(0, 2), ['M0,30h20', 'M40,30h60'])
  assert.deepEqual(layer.parts[0].indices, [2])
  const other = { dividers: [square, 'M30 20H50V40H30Z'] }
  assert.deepEqual(combineGuides(other, [0, 1], false), [0])
  assert.equal(new paper.Path(other.dividers[0]).area, 600)
})

test('custom part anchors follow transformed centers and edges without catalog metadata', () => {
  const layer = { dividers: ['M50 30H150V90H50Z'], parts: [{ source: 'old', indices: [0] }] }
  const sites = attachmentSites(layer)
  const part = findPart('w-petal')
  for (const [x, y] of [
    [100, 60],
    [100, 30],
    [100, 90],
    [50, 60],
    [150, 60],
  ]) {
    const result = layoutPart(part, {}, doc, { x: x + 4, y: y - 3 }, sites)
    assert.equal(result.match.x, x)
    assert.equal(result.match.y, y)
  }
  assert.equal(layoutPart(part, {}, doc, { x: 200, y: 200 }, sites).match, undefined)
})
