import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { setup, save, toolOptions } from './canvas-helpers.js'

const action = (page, name) =>
  page
    .locator('[data-action="' + name + '"]')
    .first()
    .click()
const saved = (page) => page.waitForSelector('#status[title*=저장됨]', { state: 'attached' })
const download = async (page, name) => {
  const [file] = await Promise.all([page.waitForEvent('download'), action(page, name)])
  return readFile(await file.path())
}

test('independent shapes, gesture cancellation and hidden drawing selection', async ({ page }) => {
  const { click, drag } = await setup(page)
  await page.keyboard.press('b')
  for (const [j, kind] of ['직사각형', '원', '다각형', '별'].entries()) {
    await toolOptions(page)
    await page.getByRole('button', { name: '기본 도형 · ' + kind, exact: true }).click()
    if (j === 0) await drag(180, 430, 280, 510)
    else await click(180 + j * 250, 430)
  }
  const shapes = await save(page)
  expect(shapes).toHaveLength(4)
  expect(shapes.every((item) => !item.balls && item.d.endsWith('Z'))).toBeTruthy()
  expect(shapes[0].d.match(/L/g)).toHaveLength(3)
  expect(shapes[1].d.match(/C/g)).toHaveLength(4)
  expect(shapes[2].d.match(/L/g)).toHaveLength(4)
  expect(shapes[3].d.match(/L/g)).toHaveLength(9)
  await page.keyboard.press('p')
  await click(300, 300)
  await page.keyboard.press('Delete')
  await page.keyboard.press('Backspace')
  const before = await save(page)
  expect(before).toHaveLength(5)
  await page.mouse.down()
  await page.mouse.move(680, 500)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.mouse.up()
  await click(600, 250)
  expect((await save(page)).slice(0, -1)).toEqual(before)
  expect(await save(page)).toHaveLength(6)
})

test('one-color legacy palette can draw a blob and switch back to pen', async ({ page }) => {
  await setup(page)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await action(page, 'panel:export')
  const project = JSON.parse(await download(page, 'save'))
  for (const frame of project.frames) frame.palette = ['#007799']
  await page.locator('#file').setInputFiles({
    name: 'one.hydraw',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  })
  await page.locator('#go').click()
  await page.keyboard.press('b')
  await page.locator('#art').click()
  await page.keyboard.press('p')
  expect((await save(page))[0].fill).toBe('#007799')
  expect(errors).toEqual([])
})

test('personal pen presets persist locally and apply to the next stroke', async ({ page }) => {
  await setup(page)
  await page.keyboard.press('p')
  await toolOptions(page)
  const library = page.locator('.brush-library')
  await page.locator('#panel').getByText('마커', { exact: true }).click()
  await library.locator('summary').click()
  await page.getByLabel('프리셋 이름').fill('여름 & 가을')
  await page.getByRole('button', { name: '현재 펜 저장' }).click()
  await saved(page)
  await page.reload()
  await page.locator('#art').waitFor()
  await action(page, 'tool:pen')
  await toolOptions(page)
  await library.locator('summary').click()
  await page.getByRole('button', { name: '프리셋 적용 · 여름 & 가을' }).click()
  await page.locator('#art').click()
  expect((await save(page))[0]).toMatchObject({ tip: 'marker', size: 28, opacity: 0.72 })
  await expect(library).toHaveJSProperty('open', true)
  await page.getByRole('button', { name: '프리셋 삭제 · 여름 & 가을' }).click()
  await expect(library.getByText(/여름/)).toHaveCount(0)
})

test('offline photo underlay survives reload, SVG, PNG and non-destructive library restore', async ({
  page,
}) => {
  await setup(page, '', true)
  const png = await sharp({ create: { width: 20, height: 12, channels: 3, background: '#e21d38' } })
    .png()
    .toBuffer()
  await page.locator('#file').setInputFiles({ name: 'red.png', mimeType: 'image/png', buffer: png })
  await expect(page.locator('#toast')).toContainText('사진 밑그림')
  await saved(page)
  await page.reload()
  await saved(page)
  const [image] = await save(page)
  expect(image).toMatchObject({ rasterWidth: 20, rasterHeight: 12 })
  expect(image.raster).toContain('data:image/png;base64,')
  await action(page, 'panel:export')
  const svg = (await download(page, 'svg')).toString()
  expect(svg).toContain('<image ')
  expect(svg).toContain(image.raster)
  await action(page, 'panel:export')
  const color = await sharp(await download(page, 'png'))
    .extract({ left: 1200, top: 900, width: 1, height: 1 })
    .raw()
    .toBuffer()
  expect(color[0]).toBeGreaterThan(color[1] + 110)
  await action(page, 'drawingList')
  const backup = await download(page, 'libraryBackup')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), action(page, 'libraryRestore')])
  await chooser.setFiles({ name: 'all.hydraw-backup', mimeType: 'application/json', buffer: backup })
  await page.locator('#restoreLibrary').click()
  await saved(page)
  await page.reload()
  await saved(page)
  expect(await save(page)).toEqual([image])
  await action(page, 'drawingList')
  await expect(page.locator('.drawing-list li')).toHaveCount(4)
})
