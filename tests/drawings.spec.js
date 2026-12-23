import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { setup, save } from './canvas-helpers.js'

const action = (page, key) => page.locator(`[data-action="${key}"]`).first().click()
const title = (page) => page.locator('#top .title')
const list = (page) => page.locator('.drawing-list li')
const saved = (page) => page.waitForSelector('#status[title*=저장됨]', { state: 'attached' })
const rename = async (page, from, to) => {
  await page.getByRole('button', { name: '이름 변경 · ' + from, exact: true }).click()
  await page.getByRole('textbox', { name: '이름', exact: true }).fill(to)
  await page.getByRole('button', { name: '확인', exact: true }).click()
}

test('the library retains drawings and each undo cursor across switching and reload', async ({
  page,
}, info) => {
  const { drag } = await setup(page)
  await page.keyboard.press('p')
  await drag(400, 300, 700, 400)
  const firstStroke = await save(page)
  await action(page, 'undo')
  await action(page, 'drawingList')
  await rename(page, '제목 없는 그림', '첫 번째 그림')
  await page.locator('#modal').getByRole('button', { name: '새 그림', exact: true }).click()
  await action(page, 'new:2')
  await action(page, 'undo')
  await expect(title(page)).toHaveText('첫 번째 그림')
  await action(page, 'redo')
  await action(page, 'redo')
  await expect(title(page)).toHaveText('상자 속 고양이')
  await action(page, 'drawingList')
  await rename(page, '첫 번째 그림', '바다 & 산')
  await expect(list(page).locator('.drawing-current')).toHaveCount(1)
  await list(page).filter({ hasText: '바다 & 산' }).locator('.drawing-open').click()
  await expect(title(page)).toHaveText('바다 & 산')
  await expect(page.locator('[data-action=redo]')).toBeDisabled()
  expect(await save(page)).toEqual(firstStroke)
  await action(page, 'undo')
  await saved(page)
  await page.reload()
  await expect(title(page)).toHaveText('바다 & 산')
  expect(await save(page)).toEqual([])
  await action(page, 'redo')
  expect(await save(page)).toEqual(firstStroke)
  await action(page, 'drawingList')
  await expect(list(page)).toHaveCount(3)
  await expect(list(page).filter({ hasText: '상자 속 고양이' })).toHaveCount(1)
  await page.screenshot({ path: info.outputPath('drawing-list.png') })
})

test('mobile matches independent copies and deletes drawings only after confirmation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await expect(title(page)).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const original = JSON.parse(await readFile(await download.path(), 'utf8'))
  expect(original.library).toBeUndefined()
  await page.locator('#file').setInputFiles({
    name: 'copy.hydraw',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(original)),
  })
  await page.locator('#go').click()
  await action(page, 'undo')
  await action(page, 'redo')
  await action(page, 'drawingList')
  await expect(list(page)).toHaveCount(2)
  const current = list(page).filter({ has: page.locator('[aria-current=true]') })
  await current.getByTitle('삭제 · 해안의 오후').click()
  await page.locator('#modal').getByRole('button', { name: '취소', exact: true }).click()
  await expect(list(page)).toHaveCount(2)
  await current.getByTitle('삭제 · 해안의 오후').click()
  await page.locator('[data-action^="drawingRemove:"]').click()
  await expect(list(page)).toHaveCount(1)
  await current.getByTitle('삭제 · 해안의 오후').click()
  await page.locator('[data-action^="drawingRemove:"]').click()
  await expect(list(page)).toHaveCount(1)
  await expect(current).toContainText('제목 없는 그림')
  await action(page, 'dismiss')
  await saved(page)
  await page.reload()
  await expect(title(page)).toHaveText('제목 없는 그림')
  await action(page, 'drawingList')
  await expect(list(page)).toHaveCount(1)
})

test('v1 autosave drawings survive editing after undoing a document creation', async ({ page }) => {
  await page.goto('/')
  await expect(title(page)).toBeVisible()
  await page.evaluate(async () => {
    const request = indexedDB.open('hydraw-studio', 1)
    await new Promise((resolve, reject) => {
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const tx = request.result.transaction('local', 'readwrite')
        const frame = {
          bg: '#ffffff',
          palette: ['#ffffff'],
          style: { preset: 'none' },
          layers: [
            {
              id: 'ink',
              name: '선화',
              role: 'ink',
              items: [],
              visible: true,
              opacity: 1,
              blend: 'normal',
            },
          ],
        }
        tx.objectStore('local').put(
          {
            version: 1,
            index: 1,
            items: [],
            frames: [
              { ...frame, name: '이전 그림' },
              { ...frame, docId: 'current', name: '현재 그림' },
              { ...frame, docId: 'later', name: '다음 그림' },
            ],
          },
          'session',
        )
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
      }
    })
  })
  await page.reload()
  await expect(title(page)).toHaveText('현재 그림')
  await action(page, 'redo')
  await expect(title(page)).toHaveText('다음 그림')
  await action(page, 'undo')
  await page.keyboard.press('p')
  await page.locator('#art').click()
  await expect(page.locator('[data-action=redo]')).toBeDisabled()
  await saved(page)
  await page.reload()
  await action(page, 'drawingList')
  await expect(list(page).locator('strong')).toHaveText(['다음 그림', '현재 그림', '이전 그림'])
  await list(page).filter({ hasText: '다음 그림' }).locator('.drawing-open').click()
  await expect(title(page)).toHaveText('다음 그림')
  expect(await save(page)).toEqual([])
})
