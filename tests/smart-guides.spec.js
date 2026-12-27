import { test, expect } from '@playwright/test'
import { setup, toolOptions } from './canvas-helpers.js'

test('dragging a node shows alignment with stationary nodes until release or cancellation', async ({
  page,
}) => {
  const { click, xy } = await setup(
    page,
    '<path fill="#859fff" transform="translate(100 100) scale(2)" d="M100 100L200 60L300 200L140 250Z"/>',
  )
  await click(450, 400)
  await toolOptions(page)
  await page.getByRole('button', { name: '노드 편집', exact: true }).click()
  const lines = page.locator('#overlay [data-smart-guide]')
  await page.mouse.move(...xy(300, 300))
  await page.mouse.down()
  await expect(lines).toHaveCount(0)
  await page.mouse.move(...xy(380, 220))
  await expect(lines).toHaveCount(2)
  await expect(page.locator('#overlay [data-transform-size]')).toHaveCount(0)
  await page.mouse.move(...xy(340, 270))
  await expect(lines).toHaveCount(0)
  await page.mouse.move(...xy(380, 270))
  await expect(lines).toHaveCount(1)
  await expect(lines).toHaveAttribute('data-smart-guide', 'x')
  await page.mouse.up()
  await expect(lines).toHaveCount(0)
  await page.mouse.down()
  await page.mouse.move(...xy(330, 220))
  await expect(lines).toHaveAttribute('data-smart-guide', 'y')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.mouse.up()
  await expect(lines).toHaveCount(0)
})

test('alignment overlays disappear on release and on a cancelled resize', async ({ page }) => {
  await setup(page, '<rect x="180" y="210" width="140" height="80" fill="#859fff"/>')
  const art = await page.locator('#art').boundingBox()
  const point = (x, y) => [art.x + (x * art.width) / 1200, art.y + (y * art.height) / 900]
  const lines = page.locator('#overlay [data-smart-guide]')
  const size = page.locator('#overlay [data-transform-size]')
  await page.mouse.move(...point(250, 250))
  await page.mouse.down()
  await page.mouse.move(...point(600, 450), { steps: 3 })
  await expect(lines).toHaveCount(2)
  await expect(size).toContainText('140 × 80 px')
  await page.mouse.up()
  await expect(lines).toHaveCount(0)
  await expect(size).toHaveCount(0)
  const handle = page.locator('#overlay [data-handle=scale]').nth(2)
  const initial = await handle.boundingBox()
  await page.mouse.move(initial.x + initial.width / 2, initial.y + initial.height / 2)
  await page.mouse.down()
  await page.mouse.move(...point(850, 600), { steps: 3 })
  await expect(size).toHaveCount(1)
  await expect(size).not.toContainText('140 × 80 px')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.mouse.up()
  await expect(size).toHaveCount(0)
  await expect(await handle.boundingBox()).toEqual(initial)
})
