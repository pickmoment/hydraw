import { expect, test } from '@playwright/test'
import { currentFrame, downloadText, savedProject } from './canvas-helpers.js'

const title = (page) => page.locator('#top .title')
const saved = (page) => expect(page.locator('#status')).toHaveAttribute('title', /저장됨/)
const library = (page) => page.locator('#top [data-action="drawingList"]').click()
const row = (page, name) =>
  page.locator('.drawing-list li').filter({ has: page.getByText(name, { exact: true }) })
const drawingId = async (entry) => {
  const action = await entry.locator('.drawing-open').getAttribute('data-action')
  return decodeURIComponent(action.slice('drawingOpen:'.length))
}

const names = Array.from({ length: 20 }, (_, i) => '보관 그림 ' + String(i + 1).padStart(2, '0'))

async function seed(page) {
  await page.goto('/')
  await saved(page)
  const { data } = await savedProject(page)
  const ids = names.map((_, index) => 'archived-' + index)
  const backup = {
    version: data.version,
    active: ids.at(-1),
    trail: ids,
    drawings: ids.map((id, index) => {
      const copy = structuredClone(data)
      for (const { frame } of copy.records) {
        frame.docId = id
        frame.name = names[index]
      }
      return copy
    }),
  }
  await page.locator('#file').setInputFiles({
    name: 'library.hydraw-backup',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await page.locator('#restoreLibrary').click()
  await expect(title(page)).toHaveText(names.at(-1))
  await saved(page)
}

async function trackReads(page, skipPreviews = false) {
  await page.addInitScript((skipPreviews) => {
    window.historyReads = []
    window.completedReads = []
    const getAll = IDBObjectStore.prototype.getAll
    IDBObjectStore.prototype.getAll = function (range, count) {
      if (this.name === 'local' && range?.lower?.[0] === 'frame') {
        const id = range.lower[1]
        window.historyReads.push(id)
        this.transaction.addEventListener('complete', () => window.completedReads.push(id))
      }
      return getAll.call(this, range, count)
    }
    if (skipPreviews) {
      const observe = IntersectionObserver.prototype.observe
      IntersectionObserver.prototype.observe = function (target) {
        if (!target.matches('canvas[data-drawing]')) observe.call(this, target)
      }
    }
  }, skipPreviews)
  await page.reload()
}

test('offscreen previews wait for scrolling and the backup includes unseen drawings', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 640 })
  await seed(page)
  await trackReads(page)
  await library(page)

  const visible = row(page, names.at(-2))
  const offscreen = row(page, names[0])
  const unseen = row(page, names[9])
  const visibleId = await drawingId(visible)
  const offscreenId = await drawingId(offscreen)
  const unseenId = await drawingId(unseen)
  const reads = () => page.evaluate(() => window.historyReads)
  await expect.poll(reads).toContain(visibleId)
  expect(await reads()).not.toContain(offscreenId)
  await expect(offscreen).not.toBeInViewport()
  await offscreen.scrollIntoViewIfNeeded()
  await expect.poll(reads).toContain(offscreenId)
  await expect(offscreen.locator('canvas')).toHaveJSProperty('width', 192)
  expect(await reads()).not.toContain(unseenId)

  const data = JSON.parse(
    await downloadText(page, () => page.locator('[data-action="libraryBackup"]').click()),
  )
  expect(await reads()).toContain(unseenId)
  expect(data.drawings.map(currentFrame).map(({ name }) => name)).toEqual(expect.arrayContaining(names))
  expect(data.drawings).toHaveLength(names.length + 1)
})

test('library actions load their drawings and closing the dialog cancels opening one', async ({
  page,
}) => {
  await seed(page)
  await trackReads(page, true)
  await library(page)
  const reads = () => page.evaluate(() => window.historyReads)

  const canceled = row(page, names[0])
  const canceledId = await drawingId(canceled)
  await canceled.locator('.drawing-open').evaluate((button) => {
    button.click()
    button.closest('dialog').close()
  })
  await expect.poll(() => page.evaluate(() => window.completedReads)).toContain(canceledId)
  await expect(title(page)).toHaveText(names.at(-1))

  await library(page)
  const renamed = row(page, names[1])
  const renamedId = await drawingId(renamed)
  await renamed.getByRole('button', { name: '이름 변경 · ' + names[1] }).click()
  expect(await reads()).not.toContain(renamedId)
  await page.getByRole('textbox', { name: '이름', exact: true }).fill('이름을 바꾼 그림')
  await page.getByRole('button', { name: '확인', exact: true }).click()
  await expect(row(page, '이름을 바꾼 그림')).toBeVisible()
  expect(await reads()).toContain(renamedId)

  const original = row(page, names[2])
  const originalId = await drawingId(original)
  await original.getByRole('button', { name: '복제 · ' + names[2] }).click()
  const copy = names[2] + ' 복사본'
  await expect(title(page)).toHaveText(copy)
  expect(await reads()).toContain(originalId)
  await saved(page)

  await page.reload()
  await library(page)
  const fallbackId = await drawingId(row(page, names.at(-1)))
  expect(await reads()).not.toContain(fallbackId)
  await row(page, copy)
    .getByRole('button', { name: '삭제 · ' + copy })
    .click()
  await page.locator('[data-action^="drawingRemove:"]').click()
  await expect(title(page)).toHaveText(names.at(-1))
  expect(await reads()).toContain(fallbackId)

  const removed = row(page, names[3])
  const removedId = await drawingId(removed)
  await removed.getByRole('button', { name: '삭제 · ' + names[3] }).click()
  await page.locator('[data-action^="drawingRemove:"]').click()
  await expect(removed).toHaveCount(0)
  expect(await reads()).toContain(removedId)
})

test('a backup from a stale tab explains why a removed drawing could not load', async ({
  page,
  context,
}) => {
  await seed(page)
  await trackReads(page, true)
  await library(page)

  const other = await context.newPage()
  await other.goto('/')
  await library(other)
  await row(other, names[0])
    .getByRole('button', { name: '삭제 · ' + names[0] })
    .click()
  await other.locator('[data-action^="drawingRemove:"]').click()
  await expect(row(other, names[0])).toHaveCount(0)
  await saved(other)
  await other.close()

  await page.locator('[data-action="libraryBackup"]').click()
  await expect(page.locator('.drawing-load-message')).toHaveText(
    /목록 백업을 만들지 못했어요.*다른 탭에서.*새로고침/,
  )
  await expect(title(page)).toHaveText(names.at(-1))
})
