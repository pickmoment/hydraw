import { test, expect } from '@playwright/test'
import { setup, save } from './canvas-helpers.js'

test('mobile gallery reopens a recent drawing and focus mode restores the dock', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page)
  await page.locator('#top .logo').click()
  const gallery = page.locator('.gallery-layout')
  await expect(gallery.locator('.recent-drawings canvas')).toHaveCount(2)
  expect(
    await page.locator('#modal').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1)
  await gallery.locator('.recent-drawings').getByText('해안의 오후').click()
  await expect(page.locator('#top .title')).toHaveText('해안의 오후')
  await page.locator('#top .title').click()
  await page.locator('#panel').getByText('집중 모드').click()
  await expect(page.locator('#dock')).toBeHidden()
  await page.locator('#exit-focus').click()
  await expect(page.locator('#dock')).toBeVisible()
})

test('brush summary changes the next stroke and restores settings after managing layers', async ({
  page,
}) => {
  const { drag } = await setup(page)
  await page.keyboard.press('p')
  const quick = page.locator('#properties')
  await expect(quick.locator('.pen-kinds button svg')).toHaveCount(6)
  await quick.getByRole('button', { name: '붓펜' }).click()
  const size = quick.getByLabel('굵기 값', { exact: true })
  await size.fill('39')
  await size.press('Enter')
  const alpha = quick.getByLabel('불투명도 값')
  await alpha.fill('66')
  await alpha.press('Enter')
  await size.fill('50')
  await size.press('Escape')
  await expect(size).toHaveValue('39')
  await expect(page.locator('#tool-summary')).toContainText('39 px')
  const button = page.locator('#side .layer-button')
  await expect(button).toHaveText('레이어 1', { useInnerText: true })
  await button.click()
  const layers = page.locator('#panel')
  await expect(quick).toBeHidden()
  await expect(layers.locator('.layerRow')).toHaveCount(1)
  await expect(layers.locator('.current')).toBeVisible()
  await page.locator('#tool-return').click()
  await expect(size).toBeVisible()
  await expect(size).toHaveValue('39')
  await drag(400, 300, 800, 500)
  expect((await save(page))[0]).toMatchObject({ size: 39, opacity: 0.66, tip: 'taper' })
  await button.click()
  await layers.getByTitle('새 레이어').click()
  await expect(layers.locator('.current .grow')).toHaveText('레이어 2')
  await expect(button.locator('small')).toHaveText(['레이어 2', '· 총 2개'])
  await button.click()
  await expect(quick).toBeVisible()
  await expect(size).toHaveValue('39')
  await expect(alpha).toHaveValue('66')
  await page.locator('#colors .swatch').nth(1).click()
  await page.locator('#colors .swatch').nth(2).click()
  await page.locator('#recent-colors button').first().click()
  await expect(page.locator('#colors .swatch').nth(1)).toHaveAttribute('aria-pressed', 'true')
})

test('resizing the inspector preserves manual zoom, focus mode and saved workspace preferences', async ({
  page,
}, info) => {
  await page.goto('/')
  await page.locator('#dock [data-action="tool:pen"]').click()
  const split = page.getByRole('separator', { name: '속성 패널 너비' })
  const sidebar = page.locator('#inspector')
  const art = page.locator('#art')
  const before = await sidebar.boundingBox()
  const grip = await split.boundingBox()
  await page.mouse.move(grip.x + 4, grip.y + 150)
  await page.mouse.down()
  await page.mouse.move(grip.x - 56, grip.y + 150, { steps: 5 })
  await page.mouse.up()
  await expect(sidebar).toHaveCSS('width', before.width + 60 + 'px')
  await page.locator('[data-action=plus]').click()
  const zoomed = await art.boundingBox()
  await split.press('ArrowRight')
  expect((await art.boundingBox()).x).toBeCloseTo(zoomed.x + 6, 1)
  expect((await art.boundingBox()).width).toBe(zoomed.width)
  await page.locator('#top .title').click()
  const file = page.locator('#panel')
  await file.getByText('다크', { exact: true }).click()
  await file.getByLabel('배경 점 격자').check()
  await file.getByLabel('스마트 안내선').uncheck()
  await page.reload()
  await expect(sidebar).toHaveCSS('width', before.width + 48 + 'px')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('html')).toHaveClass(/dots/)
  await expect(page.locator('#properties').getByLabel('스마트 안내선')).not.toBeChecked()
  await page.keyboard.press('p')
  await page.screenshot({ path: info.outputPath('studio-dark.png') })
  const box = await art.boundingBox()
  await page.keyboard.press('1')
  await expect(sidebar).toBeHidden()
  await expect(page.locator('#top')).toBeHidden()
  await page.keyboard.press('1')
  await expect(sidebar).toBeVisible()
  expect(await art.boundingBox()).toEqual(box)
  await page.locator('.logo').click()
  await expect(page.locator('.gallery-layout')).toBeVisible()
  await page.screenshot({ path: info.outputPath('studio-gallery.png') })
})

test('compact screens keep quick settings, palette and layer controls reachable', async ({
  page,
}, info) => {
  await page.goto('/')
  await page.locator('#dock [data-action="tool:pen"]').click()
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [844, 390],
    [900, 600],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    const desktop = width >= 900
    const button = page.locator(desktop ? '#properties .detail-button' : '#quick-tool')
    await expect(button).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#side .layer-button')).toBeInViewport({
      ratio: 1,
    })
    await expect(page.locator('#colors .rainbow')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#colors .swatch').first()).toBeInViewport({ ratio: 1 })
    await page.mouse.move(0, 0)
    await page.screenshot({ path: info.outputPath('studio-' + width + '.png') })
    await button.click()
    await expect(page.locator('#panel .pen-kinds')).toBeVisible()
    await page.locator('#panel').getByTitle('닫기').click()
  }
})
