import assert from 'node:assert/strict'
import test from 'node:test'
import paper from 'paper'
import { captureSketchElement, penDividers } from '../src/scene/sketch-elements.js'

paper.setup([1200, 900])
const xy = ({ x, y }) => [x, y]

test('sketch-library packs multiple lines around their own bounds without changing their spacing', () => {
  const sketch = captureSketchElement(['M300 410L500 410', 'M340 410L380 410'])
  assert.deepEqual(sketch.size, { width: 200, height: 1 })
  const lines = sketch.dividers.map((pathData) => new paper.Path({ pathData, insert: false }))
  assert.deepEqual(
    lines.map((line) => xy(line.firstSegment.point)),
    [
      [0, 0.5],
      [40, 0.5],
    ],
  )
  assert.deepEqual(
    lines.map((line) => xy(line.lastSegment.point)),
    [
      [200, 0.5],
      [80, 0.5],
    ],
  )
})

test('sketch-library transforms pen curves and omits dots and painted shapes', () => {
  const source = [
    { d: 'M0 0L10 0L10 10Z' },
    { d: 'M20 30Z', spine: 'M20 30' },
    { d: 'M0 0Z', spine: 'M10 10C20 10 20 25 25 25Z', m: [0, 2, -3, 0, 5, 7] },
  ]
  const before = structuredClone(source)
  const [pathData, ...rest] = penDividers(source)
  assert.equal(rest.length, 0)
  const path = new paper.Path({ pathData, insert: false })
  assert.equal(path.closed, true)
  assert.deepEqual(xy(path.firstSegment.point), [-25, 27])
  assert.deepEqual(xy(path.firstSegment.handleOut), [0, 20])
  assert.deepEqual(xy(path.lastSegment.point), [-70, 57])
  assert.deepEqual(xy(path.lastSegment.handleIn), [0, -10])
  assert.deepEqual(source, before)
})
