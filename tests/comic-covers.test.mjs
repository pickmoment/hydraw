import test from 'node:test'
import assert from 'node:assert/strict'
import { newBook, presets } from '../src/comic/model.js'
import { makeCover, pageTemplate, useTemplate } from '../src/comic/covers.js'
import { readBook } from '../src/comic/store.js'

const ctx = {
  save() {},
  restore() {},
  measureText(text) {
    return { width: parseFloat(this.font.split(' ')[1]) * text.length }
  },
}

test('cover and ending only use chosen artwork, captions and title fields', () => {
  for (const preset of presets) {
    const book = newBook(preset, '연재 제목 '.repeat(12))
    const original = structuredClone(book)
    const fields = { headline: book.title, subline: '1화', credit: '작가' }
    const character = { type: 'actor', id: 'original', species: '토끼', pose: '걷기', w: 240, h: 280 }
    const page = makeCover(book, 'cover', ctx, { fields, character })
    const { items, w, h } = page.panels[0]
    assert.equal(items[0].pose, '걷기')
    assert.notEqual(items[0].id, character.id)
    assert.equal(items[1].text, book.title)
    for (const i of items)
      assert.ok(i.x >= 0 && i.y >= 0 && i.w + i.x <= w + 0.01 && i.h + i.y <= h + 0.01)
    assert.deepEqual(book, original)
    const template = pageTemplate(book, page, 'cover', '시리즈')
    const next = useTemplate(book, template, { subline: '2화' }, ctx)
    assert.equal(next.panels[0].items[2].text, '2화')
    assert.equal(items[2].text, '1화')
    assert.notEqual(next.panels[0].items[0].id, items[0].id)
    const blank = makeCover(book, 'ending', ctx)
    assert.equal(blank.panels[0].items.length, 0)
    const restored = readBook(JSON.stringify({ ...book, pages: [page, next, blank], shelf: [template] }))
    assert.equal(restored.shelf[0].page.panels[0].items[2].text, '1화')
  }
})
test('own drawings fit between the captions or fill the full page without distortion', () => {
  for (const preset of presets) {
    const book = newBook(preset)
    const art = { id: 'art', doc: { name: '나의 그림', width: 1200, height: 900 } }
    const fields = { headline: '제목', subline: '회차', credit: '작가' }
    const page = makeCover(book, 'cover', ctx, { fields, art })
    const [drawing, , subtitle, credit] = page.panels[0].items
    assert.ok(drawing.y >= subtitle.y + subtitle.h)
    assert.ok(drawing.y + drawing.h <= credit.y)
    assert.equal(drawing.asset, 'art')
    const full = makeCover(book, 'ending', ctx, { fields, art, placement: 'fill' })
    const background = full.panels[0].items[0]
    assert.equal(full.margin, 0)
    assert.ok(background.w >= book.width - 0.01 && background.h >= book.height - 0.01)
    assert.ok(Math.abs(background.w / background.h - 4 / 3) < 0.001)
  }
})
test('a selected comic panel remains individually editable on an ending page', () => {
  const book = newBook(presets[0])
  const source = book.pages[0].panels[0]
  source.items.push(
    { type: 'actor', id: 'speaker', x: 80, y: 100, w: 120, h: 140 },
    { type: 'bubble', id: 'words', target: 'speaker', text: '문장', x: 30, y: 15, w: 200, h: 72 },
  )
  const page = makeCover(book, 'ending', ctx, { source })
  const [actor, line] = page.panels[0].items
  assert.equal(line.target, actor.id)
  assert.notEqual(actor.id, 'speaker')
  assert.equal(source.items[1].target, 'speaker')
})
