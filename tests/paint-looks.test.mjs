import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluate, paintPasses, recolor } from '../src/scene/object.js'
import { applyLooks } from '../src/effects/looks.js'
import { styledBoard, newBoard } from '../src/effects/materials.js'
import { exportSVG } from '../src/io/svg.js'

const d = 'M0 0H100V100H0Z'
const coat = {
  medium: 'ink',
  strength: 0.9,
  character: 0.12,
  grainScale: 1.7,
  grainAngle: 51,
  look: 'cel',
  lookStrength: 0.4,
}

test('a coat retains its own material and palette across clipped and stacked passes', () => {
  const item = {
    d,
    fill: '#468dc0',
    ...coat,
    patches: [{ d, fill: '#937caa', look: 'vintage' }],
    underpaint: [{ fill: '#bb1111', medium: 'charcoal', strength: 0.5 }],
  }
  const initial = evaluate(item)
  const [base, top, patch] = [...paintPasses(initial.paints)]
  assert.equal(base.medium, 'charcoal')
  assert.equal(base.look, undefined)
  assert.equal(base.character, undefined)
  assert.equal(patch.medium, undefined)
  assert.equal(patch.lookStrength, 0.5)
  for (const [key, value] of Object.entries(coat)) {
    assert.equal(top[key], value)
    const before = evaluate(item)
    item[key] = typeof value === 'number' ? value / 2 : 'plain'
    assert.notEqual(evaluate(item).paints, before.paints)
    assert.equal(evaluate(item).geometry, initial.geometry)
  }
  recolor(item, '#123456')
  for (const key of Object.keys(coat)) assert.equal(item[key], undefined)
})

test('the page palette follows the local palette without changing the source or board', () => {
  const board = newBoard('hanji')
  const page = styledBoard({ board, look: 'vintage' })
  const paint = { color: '#285087', look: 'cel', lookStrength: 0.6 }
  assert.equal(styledBoard({}), undefined)
  assert.equal(styledBoard({ board, look: 'flat', lookStrength: 0 }), board)
  assert.equal(page.lookStrength, 0.5)
  assert.equal(board.look, undefined)
  const local = applyLooks(paint)
  const combined = applyLooks(paint, page)
  assert.deepEqual(combined, { ...paint, color: applyLooks({ color: local.color }, page).color })
  assert.notEqual(combined.color, local.color)
  assert.equal(paint.color, '#285087')
})

test('a full flat palette unifies colors while retaining the gradient mask in cel SVG', () => {
  const item = {
    d,
    fill: '#315588',
    look: 'flat',
    lookStrength: 1,
    gradient: { type: 'linear', angle: 0, end: '#f0da77', startAlpha: 0, endAlpha: 0.7 },
  }
  const doc = {
    width: 100,
    height: 100,
    bg: '#ffffff',
    look: 'cel',
    layers: [{ visible: true, name: 'Paint', opacity: 1, blend: 'normal', items: [item] }],
  }
  const p = applyLooks(evaluate(item).paints[0], styledBoard(doc))
  assert.equal(p.color, p.gradient.end)
  assert.equal(p.gradient.startAlpha, 0)
  assert.equal(p.gradient.endAlpha, 0.7)
  const svg = exportSVG(doc)
  assert.match(svg, /stop-opacity="0.7"/)
  assert.match(svg, /mask="url\(#fade/)
  assert.match(svg, /linearGradient id="shade/)
  assert.match(svg, /clipPath id="rim/)
  assert.equal(svg, exportSVG(structuredClone(doc)))
})
