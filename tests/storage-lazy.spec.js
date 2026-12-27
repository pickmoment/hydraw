import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { expectDamageSaved, save, setup } from './canvas-helpers.js'

const saved = (page) => expect(page.locator('#status')).toHaveAttribute('title', /저장됨/)

async function prepareInactive(page, damage) {
  await setup(page)
  await saved(page)
  const info = await page.evaluate(async (damage) => {
    const read = (req) =>
      new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const db = await read(indexedDB.open('hydraw-studio', 1))
    const tx = db.transaction('local', 'readwrite')
    const store = tx.objectStore('local')
    const { active, order } = await read(store.get('workspace'))
    const id = order.find((id) => id !== active)
    const head = await read(store.get(['drawing', id]))
    const key = ['frame', id, head.index]
    const record = await read(store.get(key))
    if (damage) {
      record.frame.layers[0].items.push('missing')
      await read(store.put(record, key))
    } else {
      delete head.name
      delete head.width
      delete head.height
      head.renamed = 'Old header'
      await read(store.put(head, ['drawing', id]))
    }
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onabort = () => reject(tx.error)
    })
    db.close()
    return { active, id, head, record }
  }, damage)
  await page.addInitScript(() => {
    window.frameReads = []
    for (const method of ['get', 'getAll']) {
      const read = IDBObjectStore.prototype[method]
      IDBObjectStore.prototype[method] = function (query, ...rest) {
        const key = query?.lower ?? query
        if (this.name === 'local' && key?.[0] === 'frame')
          window.frameReads.push([method, ...key.slice(1)])
        return read.call(this, query, ...rest)
      }
    }
  })
  await page.reload()
  await saved(page)
  return info
}

test('an inactive legacy header reads only its current frame until cross-drawing undo', async ({
  page,
}) => {
  const { active, id, head } = await prepareInactive(page, false)
  await expect(page.locator('[data-action=undo]')).toHaveAttribute('title', /Old header/)
  expect(await page.evaluate(() => window.frameReads)).toEqual([
    ['getAll', active],
    ['get', id, head.index],
  ])
  await page.keyboard.press('Control+z')
  await expect(page.locator('#top .title')).toHaveText('Old header')
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('#top .title')).toHaveText('제목 없는 그림')
  expect(await page.evaluate(() => window.frameReads.filter(([method]) => method === 'getAll'))).toEqual(
    [
      ['getAll', active],
      ['getAll', id],
    ],
  )
})

test('a damaged inactive drawing is quarantined on first use and survives later writes', async ({
  page,
}) => {
  const { active, id, head, record } = await prepareInactive(page, true)
  expect(await page.evaluate(() => window.frameReads)).toEqual([['getAll', active]])
  await page.keyboard.press('Control+z')
  await expect(page.locator('#status')).toHaveAttribute('title', /복구/)
  await expect(page.locator('#top .title')).toHaveText('제목 없는 그림')
  await expect(page.locator('[data-action=undo]')).toBeDisabled()
  await page.keyboard.press('p')
  await page.locator('#art').click()
  await expect(page.locator('[data-action=undo]')).toBeEnabled()
  await expectDamageSaved(page, id)
  await page.reload()
  await expect(page.locator('#status')).toHaveAttribute('title', /복구/)
  expect(await save(page)).toHaveLength(1)
  await page.locator('#status button').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#downloadRecovery').click(),
  ])
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toEqual({
    drawings: [{ id, head, records: [record] }],
  })
})

test('a stale directory cannot delete an unopened drawing edited in another tab', async ({
  page,
  context,
}) => {
  await setup(page)
  await saved(page)
  const other = await context.newPage()
  await other.goto('/')
  await saved(other)
  await page.keyboard.press('Control+z')
  await expect(page.locator('#top .title')).toHaveText('해안의 오후')
  await page.keyboard.press('p')
  await page.locator('#art').click()
  await saved(page)
  const edited = await save(page)

  await other.locator('[data-action=drawingList]').click()
  await other.getByTitle('삭제 · 해안의 오후').click()
  await expect(other.locator('#status')).toHaveAttribute('title', /복구/)
  await expect(other.locator('.drawing-load-message')).toContainText('불러오지 못했어요')
  await expect(other.locator('[data-action^="drawingRemove:"]')).toHaveCount(0)
  await other.reload()
  await expect(other.locator('#top .title')).toHaveText('해안의 오후')
  expect(await save(other)).toEqual(edited)
})
