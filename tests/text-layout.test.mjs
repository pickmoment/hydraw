import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { layoutText } from '../src/text/layout.js'

function subset(family, range) {
  const path = `@fontsource-variable/${family}/files/${family}-${range}-wght-normal.woff2`
  return { bytes: new Uint8Array(readFileSync(new URL(import.meta.resolve(path)))).buffer }
}

const fonts = [subset('nunito', 'latin'), subset('noto-sans-kr', 118), subset('noto-sans-kr', 113)]
const layout = (value, overrides = {}) =>
  layoutText(
    {
      value,
      size: 80,
      weight: 400,
      align: 'left',
      boxWidth: null,
      spacing: 0,
      lineHeight: 1.5,
      ...overrides,
    },
    fonts,
  )
const origin = (d) =>
  d
    .match(/^M([-.\d]+) ([-.\d]+)/)
    .slice(1)
    .map(Number)

test('real variable WOFF2 subsets preserve counters and produce independent absolute paths', async () => {
  const { d, parts } = await layout('B 안녕')
  assert.equal(parts.length, 3)
  assert.equal(d, parts.join(''))
  assert.equal(parts[0].match(/M/g).length, 3) // outer B and its two counters
  for (const path of parts) {
    assert.match(path, /^M.*Z$/)
    assert.match(path, /Q/)
    assert.equal(path.match(/M/g).length, path.match(/Z/g).length)
  }
  const heavy = await layout('B 안녕', { weight: 900 })
  for (const [index, path] of parts.entries()) assert.notEqual(heavy.parts[index], path)
  assert.equal((await layout('B 안녕')).d, d)
})

test('spacing, alignment, manual breaks and fixed-width wrapping use document coordinates', async () => {
  const pair = await layout('안안')
  const tracked = await layout('안안', { spacing: 10 })
  assert.equal(tracked.width, pair.width + 10)
  const wrapped = await layout('안안', { boxWidth: 100 })
  assert.equal(wrapped.width, 100)
  assert.equal(wrapped.height, 240)
  assert.equal(wrapped.d, (await layout('안\n안')).d)
  assert.equal(wrapped.d, (await layout('안 안', { boxWidth: 80 })).d)
  const right = await layout('안\n\n안', { align: 'right', boxWidth: 100 })
  const center = await layout('안', { align: 'center', boxWidth: 100 })
  const [leftX, top] = origin(wrapped.d)
  const [rightX, bottom] = origin(right.parts[1])
  assert.ok(Math.abs(bottom - top - 240) < 0.01)
  assert.ok(leftX < rightX)
  assert.ok(Math.abs((leftX + rightX) / 2 - origin(center.d)[0]) < 0.01)
})

test('unsupported characters and empty paths cannot silently erase text', async () => {
  await assert.rejects(layout('안😃'), /😃/)
  await assert.rejects(layout(' \n '), /보이는 글자/)
})
