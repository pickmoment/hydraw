import test from 'node:test'
import assert from 'node:assert/strict'
import { textGeometry, validText, vectorPieces } from '../src/text/model.js'

const spec = {
  value: 'O A',
  fontId: 'noto',
  size: 72,
  weight: 400,
  align: 'left',
  spacing: 0,
  lineHeight: 1.4,
  boxWidth: null,
}
const parts = ['M0 0L4 4L0 4ZM1 2L1 3L2 3Z', 'M7 0L10 4L5 4Z']
const item = {
  ...textGeometry(spec, { d: parts.join(''), parts, width: 10, height: 4 }),
  id: 'source',
  m: [1, 0, 0, 1, 20, 30],
  fill: '#ffffff',
}

test('split outlines preserve inner contours and placement without a font', () => {
  const shapes = vectorPieces(item, true)
  assert.deepEqual(
    shapes.map((s) => s.d),
    parts,
  )
  assert.equal(new Set(shapes.map((s) => s.id)).size, 2)
  for (const shape of shapes) {
    assert.equal(shape.text, undefined)
    assert.deepEqual(shape.m, item.m)
    assert.equal(shape.fill, item.fill)
  }
  assert.equal(vectorPieces(item, false)[0].d, item.d)
  assert.equal(item.text.value, spec.value)
})

test('rejects malformed editable text and invalid glyph offsets', () => {
  assert.ok(validText(item))
  for (const fields of [
    { value: '' },
    { size: Infinity },
    { align: 'start' },
    { boxWidth: -1 },
    { fontId: '../bad' },
    { ends: [] },
    { ends: [2, item.d.length] },
    { ends: [item.d.length, item.d.length] },
    { ends: [-1] },
  ]) {
    assert.ok(!validText({ ...item, text: { ...item.text, ...fields } }))
  }
})
