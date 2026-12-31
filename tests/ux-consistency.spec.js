import { openGallery } from './canvas-helpers.js'
import { test, expect } from '@playwright/test'

test('Tab leaves the canvas and focus mode has an independent shortcut and exit', async ({ page }) => {
  await page.goto('/')
  const pen = page.locator('#dock [data-action="tool:pen"]')
  await page.locator('#art').press('p')
  await page.keyboard.press('Tab')
  await expect(pen).toBeFocused()
  await page.keyboard.press('1')
  await expect(page.locator('#top')).toBeHidden()
  await page.keyboard.press('Tab')
  await expect(page.locator('#exit-focus')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('#art')).toBeFocused()
  await expect(pen).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Shift+Tab')
  await expect(page.locator('#top .primary')).toBeFocused()
  const size = page.locator('#properties').getByLabel('굵기 값', { exact: true })
  await size.press('1')
  await expect(size).toBeFocused()
  await expect(page.locator('#top')).toBeVisible()
  const detail = page.locator('#properties summary').first()
  await detail.press('Space')
  await expect(page.locator('#properties').getByLabel('필압 감도', { exact: true })).toBeVisible()
  await detail.press('Space')
  const jump = page.getByRole('button', { name: '세부 설정으로 이동' })
  await jump.press('Enter')
  await expect(detail).toBeFocused()
  await expect(page.locator('#properties .pen-properties')).toHaveJSProperty('open', true)
  await page.keyboard.press('Escape')
  await expect(jump).toBeFocused()
})

test('the first tips yield to input, preserve selection as the default and do not recur', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const hint = page.locator('#toast.hint.show')
  await expect(hint).toContainText('예제 그림')
  await openGallery(page)
  await expect(hint).toHaveCount(0)
  await page.locator('[data-action="new:0"]').click()
  await expect(page.locator('#dock .active')).toHaveText('선택')
  await expect(hint).toContainText('펜')
  await expect(page.locator('[data-action=undo]')).toHaveAttribute('title', /해안의 오후/)
  const pen = page.locator('#dock [data-action="tool:pen"]')
  await pen.click()
  await expect(hint).toContainText('한 번 더')
  await pen.click()
  await expect(hint).toHaveCount(0)
  await expect(page.locator('#panel h2')).toHaveText('펜')
  await page.reload()
  await openGallery(page)
  await page.locator('[data-action="new:0"]').click()
  await expect(hint).toHaveCount(0)
  await pen.click()
  await expect(hint).toHaveCount(0)
})

test('portrait palette shows seven colors, wheel and named settings without scrolling', async ({
  page,
}) => {
  await page.goto('/')
  await page.locator('#dock [data-action="tool:pen"]').click()
  for (const [width, height] of [
    [320, 568],
    [360, 740],
    [390, 844],
    [430, 932],
    [600, 820],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('#side .board-label')).toBeVisible()
    await expect(page.locator('#dock .symmetry-tool span')).toBeVisible()
    const strip = page.locator('#colors .swatches')
    await expect(strip.locator('button')).toHaveCount(7)
    expect(await strip.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await expect(page.locator('#colors .rainbow')).toBeInViewport({ ratio: 1 })
    await page.locator('#quick-tool').click()
    const controls = await page.locator('#workspace-controls').boundingBox()
    const panel = await page.locator('#panel').boundingBox()
    expect(panel.y + panel.height).toBeLessThan(controls.y)
    await page.keyboard.press('Escape')
  }
})
