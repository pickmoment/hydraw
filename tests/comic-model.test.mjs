import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  newBook,
  newPage,
  presets,
  layout,
  moveDivider,
  splitPanel,
  clonePanel,
  tail,
  swapContent,
} from '../src/comic/model.js'
import { compact, readBook } from '../src/comic/store.js'
import { speechDefaults } from '../src/comic/speech.js'
import { artDefaults } from '../src/comic/art.js'
import { bookSnapshots } from '../src/comic/snapshots.js'

test('comic snapshots share untouched pages and ink but isolate edits after undo', () => {
  const book = newBook(presets[5])
  const first = book.pages[0],
    second = newPage(book)
  book.pages.push(second)
  const panel = first.panels[0]
  panel.background = artDefaults('background')
  panel.items.push({
    type: 'stroke',
    x: 2,
    points: [
      [0, 0],
      [1, 1],
    ],
  })
  const snapshots = bookSnapshots(book)
  const before = snapshots.capture()
  panel.items[0].x = 10
  panel.background.scene = '공원'
  book.shelf.push({ name: '장면', panel: clonePanel(panel) })
  const after = snapshots.capture(first)
  assert.equal(after.pages[1], before.pages[1])
  assert.equal(after.pages[0].panels[0].items[0].points, panel.items[0].points)
  assert.equal(before.pages[0].panels[0].items[0].x, 2)
  assert.equal(before.pages[0].panels[0].background.scene, '침실')
  assert.equal(before.shelf.length, 0)
  book.pages.reverse()
  assert.deepEqual(snapshots.capture().pages, [after.pages[1], after.pages[0]])
  snapshots.restore(before)
  book.pages[0].panels[0].cell[2] = 0.5
  book.pages[0].panels[0].items.pop()
  assert.equal(before.pages[0].panels[0].cell[2], 1)
  assert.equal(before.pages[0].panels[0].items.length, 1)
  snapshots.restore(after)
  book.shelf.pop()
  assert.equal(after.shelf.length, 1)
  assert.equal(book.pages[0].panels[0].items[0].x, 10)
  snapshots.invalidate()
  for (const page of book.pages) page.panels[0].background = artDefaults('background')
  const all = snapshots.capture(book.pages[0])
  assert.equal(all.pages[1].panels[0].background.scene, '침실')
  assert.equal(after.pages[1].panels[0].background, undefined)
})

test('layouts, custom gutters and split cuts keep art editable', () => {
  const book = newBook(presets[0]),
    page = book.pages[0]
  layout(book, page, 4)
  const [a, b] = page.panels
  a.items.push({ ...artDefaults('actor'), id: 'cat', x: 30, y: 40, w: 120, h: 140 })
  a.background = artDefaults('background')
  moveDivider(book, page, 0, 0.5, 0.35)
  assert.equal(a.cell[2], b.cell[0])
  assert.equal(a.w + a.x + page.gutter, b.x)
  assert.ok(a.items[0].w < 120)
  swapContent(page, 0, 1)
  assert.equal(a.items.length, 0)
  assert.equal(b.items[0].id, 'cat')
  assert.equal(b.background.scene, '침실')
  layout(book, page, 1)
  assert.equal(page.panels[0].items.length, 1)
  const p = page.panels[0]
  assert.ok(splitPanel(book, page, p, { x: 0, y: 300 }, { x: p.w, y: 500 }))
  assert.equal(page.panels.length, 2)
  assert.ok(page.panels[0].shape[2][1] < page.panels[1].shape[1][1])
  assert.equal(splitPanel(book, page, p, { x: 0, y: 0 }, { x: 1, y: 1 }), false)
})

test('duplicates have independent speakers and tails follow the selected actor', () => {
  const p = newBook(presets[2]).pages[0].panels[0]
  p.items.push(
    { ...artDefaults('actor'), id: 'hero', x: 200, y: 300, w: 200, h: 250 },
    { ...speechDefaults('bubble'), id: 'hi', target: 'hero', x: 90, y: 20, w: 120, h: 54 },
  )
  const copy = clonePanel(p)
  const [actor, bubble] = copy.items
  assert.notEqual(actor.id, 'hero')
  assert.equal(bubble.target, actor.id)
  const before = tail(bubble, copy).tailY
  actor.y += 100
  assert.ok(tail(bubble, copy).tailY > before)
  assert.equal(p.items[0].y, 300)
})

test('project copies retain shelf assets, omit unused pixels, and reject incomplete input', () => {
  const book = newBook(presets[5])
  const panel = clonePanel(book.pages[0].panels[0])
  book.assets = { used: 'data:image/png;base64,AA==', unused: 'not a picture' }
  panel.items.push({ type: 'image', id: 'picture', x: 0, y: 0, w: 100, h: 100, asset: 'used' })
  book.shelf.push({ name: '내 그림', kind: 'actor', panel })
  const loaded = readBook(JSON.stringify(compact(book)))
  assert.deepEqual(Object.keys(loaded.assets), ['used'])
  assert.notEqual(loaded.id, book.id)
  assert.deepEqual(loaded.shelf, book.shelf)
  for (const broken of [{ pages: [] }, { assets: {} }, { version: 1 }, { width: 65536 }]) {
    assert.throws(() => readBook(JSON.stringify({ ...book, ...broken })))
  }
})
