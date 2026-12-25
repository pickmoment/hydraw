import assert from 'node:assert/strict'
import test from 'node:test'
import { newBook, presets } from '../src/comic/model.js'
import { sampleScript } from '../src/comic/speech.js'
import { storyboard } from '../src/comic/story.js'

const ctx = {
  save() {},
  restore() {},
  measureText(s) {
    return { width: Number.parseFloat(this.font.split(' ')[1]) * s.length }
  },
}

test('storyboard composes one or four scenes and links each speaker without mutating the project', () => {
  for (const preset of presets) {
    const book = newBook(preset)
    const pages = storyboard(book, sampleScript + '\n# 5컷\n내레이션: 끝', ctx, 4)
    assert.deepEqual(
      pages.map((page) => page.panels.length),
      [4, 1],
    )
    assert.equal(storyboard(book, sampleScript, ctx).length, 4)
    assert.equal(book.pages.length, 1)
    assert.equal(pages[0].panels[0].background.scene, '침실')
    assert.equal(pages[0].panels[2].items.find((i) => i.type === 'actor').expression, '충격')
    assert.equal(pages[1].panels[0].items[0].style, 'caption')
    for (const panel of pages[0].panels) {
      const bubble = panel.items.find((i) => i.type === 'bubble')
      const actor = panel.items.find((i) => i.type === 'actor')
      assert.equal(bubble.target, actor.id)
      assert.ok(actor.y > bubble.y + bubble.h)
      for (const i of panel.items) {
        assert.ok(i.x >= 0 && i.y >= 0 && i.w > 0 && i.h > 0)
        assert.ok(i.x + i.w <= panel.w + 0.01 && i.y + i.h <= panel.h + 0.01)
      }
    }
  }
})

test('named saved characters, artwork and scenes are copied into new panels', () => {
  const book = newBook(presets[0])
  book.shelf = [
    {
      kind: 'actor',
      name: '달이',
      panel: { items: [{ id: '1', type: 'actor', species: '토끼', shirt: '#ffaa00' }] },
    },
    {
      kind: 'actor',
      name: '별이',
      panel: { items: [{ id: '2', type: 'image', asset: 'star', w: 40, h: 80 }] },
    },
    {
      kind: 'scene',
      name: '우리 집',
      panel: {
        w: 640,
        h: 480,
        background: { scene: '거실' },
        items: [{ id: '3', type: 'image', asset: 'home', x: 100, y: 100, w: 50, h: 100 }],
      },
    },
  ]
  const before = structuredClone(book.shelf)
  const pages = storyboard(book, '배경: 우리 집\n달이: 안녕!\n표정: 웃음\n별이: 어서 와!', ctx)
  const panel = pages[0].panels[0]
  assert.equal(panel.background.scene, '거실')
  assert.equal(panel.items[0].asset, 'home')
  const actor = panel.items.find((i) => i.name === '달이')
  const artwork = panel.items.find((i) => i.name === '별이')
  assert.equal(actor.species, '토끼')
  assert.equal(actor.expression, '행복')
  assert.equal(actor.shirt, '#ffaa00')
  assert.equal(artwork.asset, 'star')
  assert.equal(artwork.w / artwork.h, 0.5)
  assert.deepEqual(
    panel.items.filter((i) => i.type === 'bubble').map((i) => i.target),
    [actor.id, artwork.id],
  )
  assert.notEqual(artwork.id, '2')
  assert.deepEqual(book.shelf, before)
})
