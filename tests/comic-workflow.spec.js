import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { downloadText } from './canvas-helpers.js'

const button = (page, cmd) => page.locator('[data-cmd="' + cmd + '"]:visible').first()
const click = (page, cmd) => button(page, cmd).click()
const save = async (page) => JSON.parse(await downloadText(page, () => click(page, 'save')))
async function open(page) {
  await page.locator('#top [data-action=comic]').click()
  await page.locator('.toon-head .title').click()
  await page.locator('.toon-menu [data-cmd=home]').click()
}
async function drag(page, x, y, toX, toY) {
  const r = await page.locator('.toon-overlay').boundingBox()
  await page.mouse.move(r.x + r.width * x, r.y + r.height * y)
  await page.mouse.down()
  await page.mouse.move(r.x + r.width * toX, r.y + r.height * toY, { steps: 9 })
  await page.mouse.up()
}

test('offline comic cuts, ink, shelf, linked lettering and project round trip', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(pathToFileURL('dist/Hydraw.html').href)
  await open(page)
  await click(page, 'new')
  await click(page, 'frames')
  await drag(page, 0.12, 0.5, 0.87, 0.5)
  await expect(page.locator('.toon-side')).toContainText('1 / 2')
  await click(page, 'insert')
  await click(page, 'quick')
  await drag(page, 0.2, 0.15, 0.6, 0.22)
  await click(page, 'insert')
  await click(page, 'actor')
  await click(page, 'sample')
  await page.getByLabel('표정', { exact: true }).selectOption('행복')
  await click(page, 'storeActor')
  await page.locator('.toon-pop input').fill('보리')
  await click(page, 'confirm')
  await click(page, 'bubble')
  await page.locator('.speech-text').fill('좋은 아침!')
  await click(page, 'select')
  await page
    .locator('.toon-overlay')
    .click({ position: { x: 60, y: (await page.locator('.toon-overlay').boundingBox()).height * 0.75 } })
  await click(page, 'insert')
  await click(page, 'shelf')
  await click(page, 'use:0')
  const data = await save(page)
  const [first, second] = data.pages[0].panels
  expect(first.items.map((i) => i.type)).toEqual(['stroke', 'actor', 'bubble'])
  expect(first.items[2].target).toBe(first.items[1].id)
  expect(second.items[0].expression).toBe('행복')
  expect(second.items[0].id).not.toBe(first.items[1].id)
  await click(page, 'menu')
  await click(page, 'home')
  const chooser = page.waitForEvent('filechooser')
  await click(page, 'import')
  await (
    await chooser
  ).setFiles({
    name: 'test.hydraw-comic',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await expect(page.locator('.toon-canvas')).toBeVisible()
  const imported = await save(page)
  expect(imported.id).not.toBe(data.id)
  expect(imported.pages).toEqual(data.pages)
  await click(page, 'pages')
  await click(page, 'cover')
  await page.locator('[name=hero]').selectOption('0')
  await page.locator('.toon-form button[type=submit]').click()
  await click(page, 'pages')
  await click(page, 'ending')
  await page.locator('[name=headline]').fill('다음 이야기')
  await page.locator('.toon-form button[type=submit]').click()
  await click(page, 'prev')
  await click(page, 'prev')
  await click(page, 'export')
  const dialog = page.locator('.comic-publisher')
  const file = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'ZIP 저장' }).click()
  expect((await file).suggestedFilename()).toMatch(/\.zip$/)
  expect(errors).toEqual([])
})

test('webtoon scroll selects neighbouring scenes, imports art and excludes edits from the drawing', async ({
  page,
}) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await open(page)
  await page.locator('[data-format="5"]').click()
  await click(page, 'demo')
  await expect(page.locator('.toon-scene')).toHaveCount(4)
  await page.locator('.toon-scene[data-scene="1"]').click()
  await expect(page.locator('.toon-footer > span')).toHaveText('2 / 4')
  await click(page, 'insert')
  await click(page, 'image')
  await click(page, 'art:0')
  await page.locator('.toon-side [data-key=transparent]').uncheck()
  const data = await save(page)
  const image = data.pages[1].panels[0].items.at(-1)
  expect(image.type).toBe('drawing')
  expect(image.transparent).toBe(false)
  expect(data.assets[image.asset].records[0].frame.layers.length).toBeGreaterThan(1)
  await click(page, 'undo')
  await click(page, 'undo')
  await expect(page.locator('.toon-footer > span')).toHaveText('2 / 4')
  await click(page, 'prev')
  await click(page, 'drawing')
  await expect(page.locator('#top .title')).toHaveText('해안의 오후')
  expect(errors).toEqual([])
})

test('portrait and desktop editing surface and downloadable single page', async ({ page }) => {
  await page.goto('/')
  await open(page)
  await click(page, 'demo')
  await page.setViewportSize({ width: 390, height: 844 })
  await click(page, 'bubble')
  await click(page, 'undo')
  await click(page, 'export')
  const file = page.waitForEvent('download')
  await page.locator('.comic-publisher').getByRole('button', { name: 'PNG 저장' }).click()
  expect((await file).suggestedFilename()).toMatch(/\.png$/)
})
