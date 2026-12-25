import { test } from 'node:test'
import assert from 'node:assert/strict'
import { artDefaults, matchArt, resolveArt } from '../src/comic/art.js'
import { inkPixels } from '../src/comic/art-photo.js'

test('Korean storyboard cues preserve actor customization unless explicitly overridden', () => {
  const base = resolveArt('actor', '토리 안경 잠옷')
  const result = { ...base, ...matchArt('actor', '식은땀 앉기') }
  assert.equal(base.species, '토끼')
  assert.equal(result.fur, base.fur)
  assert.equal(result.accessory, '안경')
  assert.equal(result.outfit, '잠옷')
  assert.equal(result.expression, '당황')
  assert.equal(result.pose, '앉기')
  assert.deepEqual(matchArt('actor', ''), {})
  assert.deepEqual(matchArt('actor', '놀람'), { expression: '충격' })
  assert.equal(artDefaults('actor').species, '고양이')
})

test('scene and effect names resolve to reproducible, serializable styles', () => {
  assert.deepEqual(matchArt('background', '사무실, 저녁'), { scene: '회사', time: '저녁' })
  assert.equal(resolveArt('background', '침실 아침').scene, '침실')
  assert.equal(resolveArt('effect', '땀').effect, '땀방울')
  assert.equal(resolveArt('effect', '영혼이탈').effect, '영혼 이탈')
  for (const type of ['actor', 'background', 'effect']) {
    const style = artDefaults(type)
    assert.deepEqual(JSON.parse(JSON.stringify(style)), style)
    assert.notEqual(style, artDefaults(type))
  }
})

test('photo styling preserves transparency, bands flat areas and inks only the boundaries', () => {
  const data = new Uint8ClampedArray(12 * 4)
  for (let x = 0; x < 12; x++) {
    const gray = x < 6 ? 77 : 194
    data.set([gray, gray, gray, x === 0 ? 0 : 128], 4 * x)
  }
  for (const mode of ['toon', 'line']) {
    const styled = data.slice()
    inkPixels(styled, 12, 1, mode)
    assert.equal(styled[0 * 4 + 3], 0)
    assert.equal(styled[9 * 4 + 3], 128)
    assert.equal(styled[2 * 4], mode === 'line' ? 255 : 64)
    assert.equal(styled[10 * 4], mode === 'line' ? 255 : 192)
    assert.ok(styled[5 * 4] < 50)
    assert.ok(styled[6 * 4] < 50)
  }
})
