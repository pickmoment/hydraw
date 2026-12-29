import { test, expect } from '@playwright/test'
import { downloadText, setup, savedProject } from './canvas-helpers.js'
import { pathToFileURL } from 'node:url'

async function openLibrary(page) {
  await page.locator('#top .title').click()
  await page.locator('[data-action="animation"]').click()
  await expect(page.locator('#animateDrawing')).toBeVisible()
}

test('animation cels, motion, undo, file import and local library stay separate from drawings', async ({
  page,
}) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await setup(page)
  const original = await savedProject(page)
  await openLibrary(page)
  await page.locator('#animateDrawing').click()
  const timeline = page.locator('#animation-timeline')
  const button = (name) => timeline.locator('[data-timeline="' + name + '"]')
  const number = timeline.locator('input').first()
  await expect(number).toHaveValue('1')
  const art = await page.locator('#art').boundingBox()
  const draw = async (fraction) => {
    await page.mouse.move(art.x + art.width * 0.3, art.y + art.height * fraction)
    await page.mouse.down()
    await page.mouse.move(art.x + art.width * 0.65, art.y + art.height * (fraction + 0.05), { steps: 8 })
    await page.mouse.up()
  }
  await draw(0.35)
  await button('blank').click()
  await expect(number).toHaveValue('2')
  await button('onion').click()
  await expect(page.locator('#animation-ghost')).toBeVisible()
  await draw(0.55)
  await button('duplicate').click()
  await expect(number).toHaveValue('3')
  await page.keyboard.press('Control+z')
  await expect(number).toHaveValue('2')
  await page.keyboard.press('Control+Shift+z')
  await expect(number).toHaveValue('3')
  await button('motion').click()
  await page.locator('.motion-form input[name=x]').fill('175')
  await page.locator('.motion-form .primary').click()
  await expect(timeline.locator('.tl-track .tl-key')).toHaveCount(2)
  await button('play').click()
  await expect(page.locator('dialog.animation-output')).toBeVisible()
  await page.locator('dialog.animation-output [data-close]').click()
  const text = await downloadText(page, () => page.keyboard.press('Control+s'))
  const movie = JSON.parse(text)
  expect(movie.tracks[0].map((c) => c.items.length)).toEqual([1, 1, 1])
  expect(movie.motion.tracks[0].keys[1].x).toBe(175)
  await page.locator('#top .animation-return').click()
  await expect(timeline).toHaveCount(0)
  expect((await savedProject(page)).data).toEqual(original.data)
  await page.reload()
  await openLibrary(page)
  await page.locator('.animation-list .grow').first().click()
  await expect(timeline.locator('.tl-track .tl-key')).toHaveCount(2)
  await page.locator('#top .animation-return').click()
  await openLibrary(page)
  await page
    .locator('#animationFile')
    .setInputFiles({ name: 'test.hydraw-anim', mimeType: 'application/json', buffer: Buffer.from(text) })
  await expect(timeline).toBeVisible()
  const copy = JSON.parse(await downloadText(page, () => page.keyboard.press('Control+s')))
  expect(copy.base.docId).not.toBe(movie.base.docId)
  expect(copy.tracks).toEqual(movie.tracks)
  expect(errors).toEqual([])
})

test('offline animation sample and mobile editing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.context().setOffline(true)
  await page.goto(pathToFileURL('dist/Hydraw.html').href)
  await page.locator('#top .logo').click()
  await page.locator('[data-action="animation:gallery"]').click()
  await page.locator('#animationSample').click()
  const grid = page.locator('#tl-grid')
  await expect(grid.locator('[data-layer]')).toHaveCount(3)
  await page.locator('[data-timeline=thumbnails]').click()
  await expect(grid.locator('canvas').first()).toBeVisible()
  await page.locator('[data-timeline=next]').click()
  await expect(grid.locator('.tl-now')).toHaveText('2')
  await page.locator('#top .primary').click()
  const output = page.locator('dialog.animation-output')
  await output.locator('[name=format]').selectOption('gif')
  await output.locator('[name=size]').selectOption('480')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    output.locator('[data-save]').click(),
  ])
  expect(download.suggestedFilename()).toMatch(/\.gif$/)
  await output.locator('[data-close]').click()
  await page.locator('#top .animation-return').click()
  await expect(grid).toHaveCount(0)
})
