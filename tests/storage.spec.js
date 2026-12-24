import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { setup, save } from './canvas-helpers.js'

const saved = (page) => expect(page.locator('#status')).toHaveAttribute('title', /저장됨/)
const list = (page) => page.locator('[data-action=drawingList]').first().click()
const title = (page) => page.locator('#top .title')
const dot = async (page, x) => {
  await page.keyboard.press('p')
  await page.locator('#art').click({ position: { x, y: 120 } })
}

test('saving an older tab retains a new drawing added in another tab', async ({ page, context }) => {
  await setup(page)
  await saved(page)
  const other = await context.newPage()
  await other.goto('/')
  await expect(title(other)).toHaveText('제목 없는 그림')
  await page.locator('[data-action=gallery]').click()
  await page.locator('[data-action="new:2"]').click()
  await saved(page)
  await dot(other, 130)
  await saved(other)
  await page.reload()
  await saved(page)
  expect(await save(page)).toHaveLength(1)
  await list(page)
  await expect(page.locator('.drawing-list strong')).toHaveText([
    '상자 속 고양이',
    '제목 없는 그림',
    '해안의 오후',
  ])
})

test('a stale tab editing the same drawing preserves both histories', async ({ page, context }) => {
  await setup(page)
  await saved(page)
  const other = await context.newPage()
  await other.goto('/')
  await expect(title(other)).toHaveText('제목 없는 그림')
  await dot(page, 140)
  await saved(page)
  const first = await save(page)
  await dot(other, 240)
  await expect(other.locator('#status')).toHaveAttribute('title', /복구/)
  const second = await save(other)
  expect(first).toHaveLength(1)
  expect(second).toHaveLength(1)
  expect(first).not.toEqual(second)
  await other.reload()
  await saved(other)
  expect(await save(other)).toEqual(second)
  await list(other)
  const copies = other.locator('.drawing-list li').filter({ hasText: '제목 없는 그림' })
  await expect(copies).toHaveCount(2)
  await copies.locator('.drawing-open:not([aria-current])').click()
  expect(await save(other)).toEqual(first)
})

test('a stale removal cannot discard edits from another tab', async ({ page, context }) => {
  await setup(page)
  await saved(page)
  const other = await context.newPage()
  await other.goto('/')
  await expect(title(other)).toHaveText('제목 없는 그림')
  await dot(page, 190)
  await saved(page)
  const original = await save(page)
  await list(other)
  await other.getByTitle('삭제 · 제목 없는 그림').click()
  await other.locator('[data-action^="drawingRemove:"]').click()
  await expect(other.locator('#status')).toHaveAttribute('title', /복구/)
  await other.reload()
  await saved(other)
  await list(other)
  await other
    .locator('.drawing-list li')
    .filter({ hasText: '제목 없는 그림' })
    .locator('.drawing-open')
    .click()
  expect(await save(other)).toEqual(original)
})

test('a failed transaction is retryable and writes only unsaved edits', async ({ page }) => {
  await setup(page)
  await saved(page)
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    window.frameWrites = []
    window.failNext = true
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'local' && key?.[0] === 'frame') {
        window.frameWrites.push(key[2])
        if (window.failNext) {
          window.failNext = false
          this.transaction.abort()
          throw new DOMException('Storage limit', 'QuotaExceededError')
        }
      }
      return put.call(this, value, key)
    }
  })
  await dot(page, 150)
  await expect(page.locator('#status')).toHaveAttribute('title', /실패/)
  await page.locator('#status button').click()
  await page.locator('#retrySave').click()
  await saved(page)
  await page.locator('#modal [data-action=dismiss]').click()
  await page.locator('#art').click({ position: { x: 230, y: 130 } })
  await saved(page)
  expect(await page.evaluate(() => window.frameWrites)).toEqual([1, 1, 2])
  await page.reload()
  await saved(page)
  expect(await save(page)).toHaveLength(2)
})

test('partial legacy migration keeps the original downloadable after a reload', async ({ page }) => {
  await page.goto('/')
  await saved(page)
  const original = await page.evaluate(async () => {
    const read = (req) =>
      new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const db = await read(indexedDB.open('hydraw-studio', 1))
    const tx = db.transaction('local', 'readwrite')
    const data = {
      version: 1,
      frames: [
        {
          docId: 'good',
          name: '이전 작업',
          bg: '#fff',
          palette: [],
          style: {},
          layers: [{ id: 'ink', name: '잉크', items: [] }],
        },
      ],
      index: 0,
      items: [],
      library: {
        order: ['bad', 'good'],
        trail: ['good'],
        drawings: [{ version: 1, index: 0, frames: [], items: [] }],
      },
    }
    await read(tx.objectStore('local').put(data, 'session'))
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onabort = () => reject(tx.error)
    })
    db.close()
    return data
  })
  await page.reload()
  await expect(title(page)).toHaveText('이전 작업')
  await page.reload()
  await expect(title(page)).toHaveText('이전 작업')
  await page.locator('#status button').click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#downloadRecovery').click(),
  ])
  expect(JSON.parse(await readFile(await file.path(), 'utf8'))).toEqual(original)
})
