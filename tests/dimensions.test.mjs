import test from 'node:test'
import assert from 'node:assert/strict'
import { placement, validSize } from '../src/shared/dimensions.js'
import { History } from '../src/storage/history.js'
import { openProject } from '../src/storage/project.js'

test('canvas bounds and centered placement retain fractions', () => {
  const from = { width: 800, height: 600 }
  const to = { width: 601, height: 300 }
  assert.deepEqual(placement(from, to), { scale: 0.5, x: 100.5, y: 0 })
  assert.deepEqual(placement(from, to, 'canvas'), { scale: 1, x: -99.5, y: -150 })
  assert.ok(validSize({ width: 1, height: 4096 }))
  for (const width of [0, -1, 1.1, NaN, 4097, '800', null, undefined])
    assert.equal(validSize({ width, height: 300 }), false)
})

test('all legacy frames reopen with default dimensions and invalid redo sizes are rejected', () => {
  const drawing = {
    name: 'old',
    bg: 'none',
    palette: [],
    style: {},
    layers: [{ id: 'ink', name: 'Ink', items: [] }],
  }
  const history = new History(drawing)
  history.add({ ...drawing, name: 'renamed' })
  history.step(-1)
  const saved = history.snapshot()
  const reopened = openProject(structuredClone(saved))
  for (const frame of [reopened.get(), reopened.step(1)]) {
    assert.equal(frame.width, 1200)
    assert.equal(frame.height, 900)
  }
  saved.frames[1].width = 320
  assert.throws(() => openProject(structuredClone(saved)))
  saved.frames[1].height = 4097
  assert.throws(() => openProject(structuredClone(saved)))
  saved.frames[1].height = 480
  assert.equal(openProject(saved).step(1).width, 320)
})
