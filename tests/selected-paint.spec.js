import { test, expect } from '@playwright/test'
import { setup, save, savedProject, openProjectFile } from './canvas-helpers.js'

const boxes =
  '<rect x="100" y="200" width="200" height="400" fill="#123456"/><rect x="400" y="200" width="200" height="400" fill="#456789"/><rect x="700" y="200" width="200" height="400" fill="#123456"/>'
const button = (page, name) =>
  page.locator('#properties').getByRole('button', { name, exact: true }).click()
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error
  })
})
async function change(page, name, value) {
  const field = page.getByLabel(name + ' 값', { exact: true })
  await field.fill(String(value))
  await field.press('Enter')
}

test('selected fills keep independent colors, gradients and strengths through tool changes and reopening', async ({
  page,
}) => {
  const { click, drag } = await setup(page, boxes)
  await click(180, 350)
  await page.keyboard.press('f')
  await button(page, '선형')
  await change(page, '시작 불투명도', 65)
  await button(page, '먹물')
  await change(page, '재료 강도', 38)
  const before = await save(page)
  expect(before[0].gradient.startAlpha).toBe(0.65)
  await page.keyboard.press('v')
  await page.keyboard.down('Shift')
  await click(480, 350)
  await page.keyboard.up('Shift')
  await page.keyboard.press('f')
  await expect(page.locator('#properties')).toContainText('선택한 면 2개')
  await expect(page.locator('#properties')).toContainText('채색 재료 · 혼합')
  await button(page, '색연필')
  await expect(page.getByLabel('재료 강도 값', { exact: true })).toHaveAttribute('placeholder', '혼합')
  await page.getByLabel('재료 강도 값', { exact: true }).fill('88')
  await page.keyboard.press('Escape')
  await page.locator('.fill-look summary').click()
  await button(page, '점묘화')
  await change(page, '면 화풍 강도', 68)
  await drag(720, 240, 820, 500)
  const after = await save(page)
  expect(after[0]).toMatchObject({ ...before[0], medium: 'pencil', look: 'dots', lookStrength: 0.68 })
  expect(after[1]).toMatchObject({
    ...before[1],
    medium: 'pencil',
    strength: 0.7,
    look: 'dots',
    lookStrength: 0.68,
  })
  expect(after[2]).toEqual(before[2])
  await page.keyboard.press('Control+z')
  await expect(page.locator('#properties')).toContainText('선택한 면 2개')
  expect((await save(page)).slice(0, 2).map((i) => i.lookStrength)).toEqual([0.5, 0.5])
  await page.keyboard.press('Control+y')
  const { data } = await savedProject(page)
  await openProjectFile(page, data)
  expect(await save(page)).toEqual(after)
  await click(180, 350)
  await page.locator('#colors .swatch').nth(1).click()
  expect((await save(page))[0]).toEqual({ ...after[0], fill: '#ff929d' })
})

test('matching color selects individual faces and new fill returns to drawing defaults', async ({
  page,
}) => {
  const { click } = await setup(page, boxes, true)
  await click(180, 350)
  await button(page, '같은 색')
  await expect(page.locator('[data-selected-paint]')).toHaveCount(2)
  await click(780, 350)
  await click(480, 350)
  await button(page, '선택한 면 채색 편집')
  await button(page, '먹물')
  const items = await save(page)
  expect(items.map((i) => i.medium)).toEqual(['ink', 'ink', undefined])
  await button(page, '새로 채우기')
  await expect(page.locator('[data-selected-paint]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '기본', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('selected pen widths and eraser are scoped to the chosen strokes', async ({ page }) => {
  const { drag, click } = await setup(page)
  await page.keyboard.press('p')
  for (const y of [200, 400, 600]) await drag(200, y, 900, y)
  const before = await save(page)
  await page.keyboard.press('v')
  await drag(100, 100, 1000, 500)
  await page.keyboard.press('p')
  await change(page, '선 굵기', 28)
  await button(page, '마커')
  const edited = await save(page)
  expect(edited.map((i) => i.opacity)).toEqual(before.map((i) => i.opacity))
  expect(edited[0]).toMatchObject({ size: 28, tip: 'marker' })
  expect(edited[1]).toMatchObject({ size: 28, tip: 'marker' })
  expect(edited[2]).toEqual(before[2])
  await page.keyboard.press('e')
  await button(page, '부분 지우기')
  await drag(500, 100, 500, 720)
  const cut = await save(page)
  expect(cut.map((i) => i.cuts?.length)).toEqual([1, 1, undefined])
  await button(page, '도형 지우기')
  await click(350, 600)
  await click(350, 200)
  expect(await save(page)).toEqual(cut.slice(1))
})

test('lasso selects enclosed objects, touch only affects a selected face', async ({ page }) => {
  const { click, drag } = await setup(page, boxes)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('f')
  await button(page, '먹물')
  await page.keyboard.press('Escape')
  await button(page, '자유 영역 선택')
  const b = await page.locator('#art').boundingBox()
  const move = (x, y) => page.mouse.move(b.x + (x * b.width) / 1200, b.y + (y * b.height) / 900)
  await move(50, 100)
  await page.mouse.down()
  for (const [x, y] of [
    [650, 100],
    [650, 700],
    [50, 700],
    [50, 100],
  ])
    await move(x, y)
  await page.mouse.up()
  await expect(page.locator('#selection')).toContainText('2개 선택')
  await page.keyboard.press('r')
  await drag(750, 300, 850, 450)
  await drag(450, 300, 550, 450)
  expect((await save(page)).map((i) => i.touches?.length)).toEqual([undefined, 1, undefined])
  await page.keyboard.press('Escape')
  await button(page, '면 선택')
  await click(480, 350)
  await button(page, '같은 재료')
  await expect(page.locator('[data-selected-paint]')).toHaveCount(3)
})

test('a selected patch stays independent of its parent and outline', async ({ page }) => {
  const { click, color } = await setup(
    page,
    '<rect x="200" y="200" width="500" height="400" fill="#112233"/><path d="M430 120V670" fill="none" stroke="black" stroke-width="8"/>',
  )
  await page.keyboard.press('f')
  await color(1)
  await click(300, 350)
  await page.keyboard.press('v')
  await button(page, '면 선택')
  await click(300, 350)
  await page.keyboard.press('f')
  await button(page, '먹물')
  await change(page, '재료 강도', 33)
  await change(page, '면 불투명도', 73)
  const [shape, line] = await save(page)
  expect(shape.medium).toBeUndefined()
  expect(shape.fill).toBe('#112233')
  expect(shape.patches[0]).toMatchObject({
    fill: '#ff929d',
    medium: 'ink',
    strength: 0.33,
    coatOpacity: 0.73,
  })
  expect(line.medium).toBeUndefined()
})

test('phone selection opens the fill controls and exits to ordinary drawing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { click } = await setup(page, boxes)
  await click(180, 350)
  await page.locator('#dock [data-action="tool:fill"]').click()
  const panel = page.locator('#panel')
  await expect(panel).toContainText('선택한 면 1개')
  await panel.getByRole('button', { name: '색연필', exact: true }).click()
  await panel.locator('[data-action="paintMode:touch"]').click()
  await expect(panel.locator('.touch-preview')).toBeVisible()
  await expect(panel).toContainText('선택한 면 1개')
  await panel.locator('[data-action="paintMode:fill"]').click()
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy()
  await panel.getByRole('button', { name: '새로 채우기' }).click()
  await expect(panel.getByRole('button', { name: '칠한 면 편집' })).toBeVisible()
  await panel.getByTitle('닫기').click()
  expect((await save(page)).map((i) => i.medium)).toEqual(['pencil', undefined, undefined])
})
