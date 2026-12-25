import { expect, test } from '@playwright/test'
import { setup, save } from './canvas-helpers.js'

const saved = (page) => expect(page.locator('#status')).toHaveAttribute('title', /저장됨/)
const title = (page) => page.locator('#top .title')

async function prepareTrail(page) {
  const { click } = await setup(page)
  await page.keyboard.press('p')
  await click(250, 300)
  const first = await save(page)
  await page.locator('[data-action=gallery]').click()
  await page.locator('[data-action="new:2"]').click()
  await saved(page)
  await page.addInitScript(() => {
    const getAll = IDBObjectStore.prototype.getAll
    window.historyReads = []
    IDBObjectStore.prototype.getAll = function (range, ...rest) {
      if (range?.lower?.[0] === 'frame') window.historyReads.push(range.lower[1])
      return getAll.call(this, range, ...rest)
    }
  })
  await page.reload()
  await expect(title(page)).toHaveText('상자 속 고양이')
  return first
}

test('startup and edits read only the current history, then repeated undo loads its neighbor once', async ({
  page,
}) => {
  const first = await prepareTrail(page)
  const reads = () => page.evaluate(() => window.historyReads)
  const initial = await reads()
  expect(initial).toHaveLength(1)
  await page.keyboard.press('p')
  await page.locator('#art').click()
  await saved(page)
  await page.keyboard.press('Control+z')
  await saved(page)
  expect(await reads()).toEqual(initial)

  // Both commands arrive before IndexedDB can finish the first one.
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) document.querySelector('[data-action=undo]').click()
  })
  await expect(title(page)).toHaveText('제목 없는 그림')
  expect(await save(page)).toEqual([])
  await page.keyboard.press('Control+y')
  expect(await save(page)).toEqual(first)
  await page.keyboard.press('Control+y')
  await expect(title(page)).toHaveText('상자 속 고양이')
  await saved(page)
  expect(await reads()).toHaveLength(2)
  expect(new Set(await reads()).size).toBe(2)

  await page.reload()
  await saved(page)
  await page.keyboard.press('Control+z')
  await expect(title(page)).toHaveText('제목 없는 그림')
  expect(await save(page)).toEqual(first)
})

test('a pending cross-drawing undo cannot replace a newer edit', async ({ page }) => {
  await prepareTrail(page)
  const before = await save(page)
  // Hold the store until the next stroke has been committed on the canvas.
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('hydraw-studio')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('local', 'readwrite')
          const store = tx.objectStore('local')
          const hold = () => {
            if (!window.releaseStore) store.get('workspace').onsuccess = hold
          }
          hold()
          tx.oncomplete = () => db.close()
          resolve()
        }
      }),
  )
  await page.keyboard.press('Control+z')
  await page.keyboard.press('p')
  await page.locator('#art').click()
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-action=redo]')).toBeEnabled()
  await page.keyboard.press('Control+y')
  await page.evaluate(() => {
    window.releaseStore = true
  })
  await saved(page)
  await expect(title(page)).toHaveText('상자 속 고양이')
  expect(await save(page)).toHaveLength(before.length + 1)
  await page.reload()
  await expect(title(page)).toHaveText('상자 속 고양이')
  expect(await save(page)).toHaveLength(before.length + 1)
})
