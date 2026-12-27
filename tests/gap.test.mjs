import test from 'node:test'
import assert from 'node:assert/strict'
import paper from 'paper'
import { checkGaps } from '../src/geometry/gaps.js'
import { traceFill } from '../src/geometry/fill.js'

paper.setup([1200, 900])

test('the leaf has no false positives and a 4px vein gap previews the actual bucket path', () => {
  const doc = { width: 1200, height: 900 }
  const p = { x: 450, y: 360 }
  const leaf = ['M265 740Q140 85 935 160Q1000 812 265 740Z', 'M265 740Q545 370 935 160']
  const intact = checkGaps(doc, leaf, p)
  assert.deepEqual(intact.gaps, [])
  const loose = Object.freeze([
    leaf[0],
    'M265 740c185.82373 -245.55279 407.98373 -438.25284 666.47998 -578.10014',
  ])
  const result = checkGaps(doc, loose, p)
  assert.equal(result.size, 328565)
  assert.equal(result.gaps.length, 1)
  const [gap] = result.gaps
  assert.equal(Math.round(gap.distance), 4)
  assert.ok(Math.abs(intact.size - gap.size) < 15)
  const data = new Uint8Array(doc.width * doc.height * 4)
  const bucket = (dividers) => traceFill({ ...doc, data, dividers }, p.x, p.y).d
  assert.equal(result.d, bucket(loose))
  assert.equal(gap.d, bucket([...loose, gap.bridge]))
})

const doc = { width: 120, height: 100 }
const p = { x: 30, y: 30 }
const square = 'M10 10H90V90H10Z'

test('a gap at the paper edge previews the same split as the repaired sketch', () => {
  const dividers = ['M60 0V94']
  const { d, gaps } = checkGaps(doc, dividers, p)
  assert.equal(d, null)
  assert.equal(gaps.length, 1)
  assert.equal(gaps[0].size, 6000)
  assert.equal(gaps[0].distance, 6)
  assert.equal(gaps[0].d, traceFill({ ...doc, dividers: ['M60 0V100'] }, p.x, p.y).d)
})

test('independent trials exclude unrelated openings and unchanged areas', () => {
  const dividers = [square, 'M40 10V86', 'M60 10V86', 'M70 10V81', 'M100 10H110V90H100V14']
  const { gaps, size } = checkGaps(doc, dividers, p)
  assert.equal(size, 6400)
  assert.deepEqual(
    gaps.map((g) => g.size),
    [2400, 4000],
  )
  assert.deepEqual(checkGaps(doc, dividers, { x: 3, y: 3 }).gaps, [])
})

test('a single gap can close an open contour but two gaps must not be silently combined', () => {
  const open = checkGaps(doc, ['M10 10H90V90H10V14'], p)
  assert.equal(open.d, null)
  assert.equal(open.gaps.length, 1)
  assert.equal(open.gaps[0].size, 6400)
  assert.deepEqual(checkGaps(doc, ['M10 10H90V44', 'M90 48V90H10V14'], p).gaps, [])
  assert.deepEqual(checkGaps(doc, ['M10 10H90V90H10V19'], p).gaps, [])
})
