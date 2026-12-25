import { test, expect } from '@playwright/test'
import { setup, save, savedProject } from './canvas-helpers.js'

test('a hidden sketch becomes visible on the next stroke, with one undo step', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { drag } = await setup(page)
  const eye = page.locator('#zoom [data-action=toggleSketch]')
  await eye.click()
  await page.locator('[data-action="tool:sketch"]').click()
  await expect(eye).toHaveAttribute('aria-pressed', 'false')
  await drag(100, 400, 800, 400)
  await expect(eye).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-divider]')).toHaveCount(1)
  expect((await savedProject(page)).layers[0].dividers).toHaveLength(1)
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-divider]')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('[data-divider]')).toHaveCount(1)
  await page.keyboard.press('f')
  await eye.click()
  await page.locator('#quick-tool').click()
  await page.getByRole('button', { name: /숨긴 밑그림/ }).click()
  await expect(page.locator('[data-divider]')).toHaveCount(1)
})

test('layer toggles keep keyboard focus and reuse the same preview', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.layer-button')).toBeVisible()
  await page.keyboard.press('l')
  const row = page.locator('.layerRow.current')
  const canvas = await row.locator('canvas').elementHandle()
  await page.keyboard.press('Shift+Tab')
  await expect(row.getByTitle('숨기기')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(row.getByTitle('보이기')).toBeFocused()
  await expect(page.locator('.layer-button')).toHaveAttribute('data-hidden', 'true')
  await page.keyboard.press('Enter')
  await expect(row.getByTitle('숨기기')).toBeFocused()
  await row.getByTitle('레이어 잠금').press('Enter')
  await expect(row.getByTitle('잠금 해제')).toBeFocused()
  await expect(page.locator('.layer-button')).toHaveAttribute('data-locked', 'true')
  expect(await canvas.evaluate((el) => el.isConnected)).toBe(true)
})

test('Ctrl+D duplicates an explicit selection only', async ({ page }) => {
  const { drag } = await setup(page)
  await page.keyboard.press('p')
  await drag(250, 200, 630, 510)
  await page.keyboard.press('Control+d')
  expect(await save(page)).toHaveLength(1)
  await page.keyboard.press('v')
  await page.keyboard.press('Control+d')
  expect(await save(page)).toHaveLength(2)
})

test('phone selection actions open stacking controls and duplicate or delete a single shape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { click } = await setup(
    page,
    '<rect x="160" y="200" width="150" height="170"/><circle cx="520" cy="340" r="50"/>',
  )
  await click(210, 240)
  const bar = page.locator('#selection')
  await expect(bar).toBeInViewport({ ratio: 1 })
  await bar.getByText('겹침 순서').click()
  await expect(bar).toBeHidden()
  await expect(page.locator('#panel .order-controls')).toBeInViewport()
  await page.locator('#panel .panel-close').click()
  await bar.getByText('복제').click()
  expect(await save(page)).toHaveLength(3)
  await bar.getByText('삭제').click()
  expect(await save(page)).toHaveLength(2)
  await expect(bar).toBeHidden()
})

test('numeric selection bounds edit a group around its upper left, cancel and undo', async ({
  page,
}) => {
  await setup(
    page,
    '<rect x="100" y="200" width="100" height="80"/><rect x="300" y="200" width="100" height="80"/>',
  )
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+g')
  const original = await save(page)
  const field = (key) => page.locator('[data-geometry=' + key + ']')
  await expect(field('W')).toHaveValue('300')
  await field('X').fill('145.5')
  await field('X').press('Tab')
  await expect(field('Y')).toBeFocused()
  await field('Y').fill('333')
  await field('Y').press('Escape')
  await expect(field('Y')).toHaveValue('200')
  await field('W').fill('600')
  await field('W').press('Enter')
  await field('H').fill('0')
  await field('H').press('Enter')
  await expect(field('H')).toHaveValue('80')
  await expect(field('X')).toHaveValue('145.5')
  const changed = await save(page)
  changed.forEach((item, i) => {
    expect(item.m[0]).toBeCloseTo(2 * original[i].m[0])
    expect(item.m[4]).toBeCloseTo(2 * (original[i].m[4] - 100) + 145.5)
    expect(item.m[5]).toBeCloseTo(original[i].m[5])
    expect(item.groups).toEqual(original[i].groups)
  })
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual(original)
})
