import { test, expect } from '@playwright/test'
import { setup, savedProject, toolOptions } from './canvas-helpers.js'

const button = (page, name) => page.getByRole('button', { name, exact: true })
async function start(page, offline = false) {
  const canvas = await setup(page, '', offline)
  await page.keyboard.press('b')
  await toolOptions(page)
  await button(page, '자 도구').click()
  return canvas
}

test('straightedge draws parallel segments, moves without ink and locks rotation', async ({ page }) => {
  const { drag, xy } = await start(page)
  const edges = page.locator('[data-ruler-edge]')
  const lines = page.locator('[data-divider]')
  const ruler = page.locator('[data-ruler=straight]')
  await expect(edges).toHaveCount(2)
  for (const edge of await edges.all()) {
    const { x, y, width } = await edge.boundingBox()
    await page.mouse.move(x + width * 0.2, y)
    await expect(page.locator('[data-ruler-point]')).toHaveCount(1)
    await page.mouse.down()
    await page.mouse.move(x + width * 0.6, y + 40, { steps: 4 })
    await page.mouse.up()
  }
  await expect(lines).toHaveCount(2)
  for (const line of await lines.all()) await expect(line).toHaveAttribute('d', /h[\d.]+$/i)
  await page.mouse.move(...xy(600, 450))
  await page.mouse.down()
  await page.mouse.move(...xy(600, 540))
  await expect(page.locator('[data-smart-guide=x]')).toHaveCount(1)
  await page.mouse.up()
  await expect(page.locator('[data-smart-guide]')).toHaveCount(0)
  await expect(lines).toHaveCount(2)
  await button(page, '30°').click()
  await page.getByLabel('각도 잠금').check()
  const grip = await page.locator('[data-ruler-handle=right]').boundingBox()
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
  await page.mouse.down()
  await page.mouse.move(grip.x - 100, grip.y - 140)
  await page.mouse.up()
  await expect(ruler).toContainText('30°')
  await page.keyboard.press('Control+z')
  await expect(lines).toHaveCount(1)
  await expect(ruler).toBeVisible()
  const { layers } = await savedProject(page)
  expect(layers[0].items).toEqual([])
  expect(layers[0].dividers).toHaveLength(1)
  await button(page, '자 초기화').click()
})

test('shape templates stamp closed boundaries and trace only the visited arc offline', async ({
  page,
}) => {
  const { drag } = await start(page, true)
  await button(page, '도형자').click()
  const edge = page.locator('[data-ruler-edge]')
  const lines = page.locator('[data-divider]')
  await button(page, '전체 그리기').click()
  await expect(lines).toHaveAttribute('d', /z$/i)
  const circle = await edge.boundingBox()
  await page.mouse.move(circle.x + circle.width / 2, circle.y)
  await page.mouse.down()
  await page.mouse.move(circle.x + circle.width, circle.y + circle.height / 2, { steps: 6 })
  await page.mouse.up()
  await expect(lines).toHaveCount(2)
  await expect(lines.last()).toHaveAttribute('d', /c/i)
  await expect(lines.last()).not.toHaveAttribute('d', /z$/i)
  await drag(600, 450, 720, 560)
  await page.getByLabel('자 모양').selectOption('polygon')
  await page.getByLabel('변의 수 값').fill('5')
  await button(page, '전체 그리기').click()
  await expect(lines).toHaveCount(3)
  await expect(lines.last()).toHaveAttribute('d', /z$/i)
  await page.keyboard.press('v')
  await expect(edge).toHaveCount(0)
  await expect(lines).toHaveCount(3)
})

test('small screen ruler controls switch between triangles, curves and perspective', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await start(page)
  const panel = page.locator('#panel')
  for (const kind of ['삼각자', '곡선자', '투시자']) {
    await button(panel, kind).click()
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    if (kind !== '투시자') await button(panel, '전체 그리기').click()
  }
  const lines = page.locator('[data-divider]')
  await expect(lines).toHaveCount(2)
  await expect(lines.first()).toHaveAttribute('d', /z$/i)
  await expect(lines.last()).toHaveAttribute('d', /c/i)
  await expect(page.locator('[data-ruler]')).toHaveCount(0)
  await button(panel, '2점').click()
  await expect(page.locator('[data-vanishing]')).toHaveCount(2)
  await button(panel, '직선자').click()
  await expect(page.locator('[data-vanishing]')).toHaveCount(0)
  await panel.getByTitle('닫기').click()
  await page.locator('#ruler-stamp').click()
  await expect(lines).toHaveCount(3)
})
