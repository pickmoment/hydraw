import { expect, test } from '@playwright/test'
import { setup, savedProject } from './canvas-helpers.js'

test('the studio submenu waits for a choice and the title can switch back with the keyboard', async ({
  page,
}) => {
  const { click } = await setup(page)
  const tool = page.locator('#dock [data-action="tool:wash"]')
  const menu = page.locator('#studio-media')
  const heading = page.locator('#properties h2')
  await page.keyboard.press('p')
  await tool.click()
  await expect(menu).toBeInViewport({ ratio: 1 })
  await expect(menu.getByRole('button')).toHaveCount(9)
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(page.locator('#dock .tool.active')).toHaveText('펜')
  await tool.click()
  await menu.getByRole('button', { name: '유화', exact: true }).click()
  await expect(menu).toBeHidden()
  await expect(heading).toHaveText('유화')
  await expect(page.getByLabel('광원 각도 값')).toBeVisible()
  await heading.getByRole('button').press('Enter')
  await expect(menu.locator('.active')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('button', { name: '아크릴화' })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await expect(heading).toHaveText('수채화')
  await expect(menu).toBeHidden()
  await tool.click()
  await click(800, 500)
  await expect(menu).toBeHidden()
  expect((await savedProject(page)).layers[0].items).toHaveLength(0)
})

test('the laptop studio fits the watercolor tray and canvas tools without scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await setup(page)
  await page.keyboard.press('w')
  const panel = page.locator('#properties')
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('#studio-media')).toBeHidden()
  for (const selector of ['.studio-current', '.wash-mixer canvas', '.studio-extras'])
    await expect(panel.locator(selector)).toBeInViewport({ ratio: 1 })
  await panel.getByRole('button', { name: '영역 안' }).click()
  await expect(panel.getByLabel('경계 지킴 값')).toBeInViewport({ ratio: 1 })
  await expect(panel.getByLabel('틈새 허용치 값')).toBeInViewport({ ratio: 1 })
  await expect(panel.locator('.wash-mixer canvas')).toBeInViewport({ ratio: 1 })
  await panel.getByRole('button', { name: '캔버스 회전' }).click()
  await expect(panel.getByLabel('화면 회전 값')).toBeInViewport({ ratio: 1 })
})

test('brush feel is folded, remembered and reset independently for each medium', async ({ page }) => {
  await setup(page)
  await page.keyboard.press('w')
  const settings = page.locator('.studio-feel')
  const texture = settings.getByLabel('질감 강도 값')
  await expect(texture).toBeHidden()
  await settings.locator('summary').click()
  await texture.fill('170')
  await texture.press('Enter')
  const start = settings.getByLabel('시작 가늘기 값')
  const end = settings.getByLabel('끝 가늘기 값')
  await start.fill('65')
  await end.fill('90')
  await end.press('Enter')
  const choose = async (name) => {
    await page.locator('.studio-current').click()
    await page.locator('#studio-media').getByRole('button', { name, exact: true }).click()
  }
  await choose('유화')
  await expect(texture).toHaveValue('100')
  await expect(start).toHaveValue('0')
  await expect(end).toHaveValue('0')
  await choose('수채화')
  await expect(texture).toHaveValue('170')
  await expect(start).toHaveValue('65')
  await expect(end).toHaveValue('90')
  await settings.getByRole('button', { name: '터치감 초기화' }).click()
  await expect(texture).toHaveValue('100')
  await expect(start).toHaveValue('0')
  await expect(end).toHaveValue('0')
  expect((await savedProject(page)).layers[0].items).toHaveLength(0)
})

test.describe('compact studio', () => {
  test.use({ hasTouch: true, isMobile: true })
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [844, 390],
  ]) {
    test(`brushes and colors stay within the initial panel at ${width} × ${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      await setup(page, '', true)
      await page.locator('#dock [data-action="tool:wash"]').tap()
      const menu = page.locator('#studio-media')
      const panel = page.locator('#panel')
      await page.evaluate(() => document.fonts.ready)
      for (const name of ['수채화', '유화', '모자이크']) {
        if (name !== '수채화') await panel.locator('.studio-current').tap()
        await expect(menu).toBeInViewport({ ratio: 1 })
        await menu.getByRole('button', { name, exact: true }).tap()
        await expect(menu).toBeHidden()
        await expect(panel.locator('h2')).toHaveText(name)
        if (width === 390 && name === '수채화')
          await expect(panel.locator('.wash-settings')).toBeInViewport({ ratio: 1 })
        await expect(panel.locator('.wash-brushes')).toBeInViewport({ ratio: 1 })
        await expect(panel.locator('.wash-paints')).toBeInViewport({ ratio: 1 })
        expect(await panel.evaluate((p) => p.scrollWidth <= p.clientWidth)).toBe(true)
      }
      await panel.getByRole('button', { name: '혼색판', exact: true }).tap()
      await expect(panel.locator('.wash-mixer canvas')).toBeInViewport({ ratio: 1 })
      await panel.locator('.studio-current').tap()
      await expect(menu.locator('.active')).toHaveText('모자이크')
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await expect(panel).toBeVisible()
    })
  }
})
