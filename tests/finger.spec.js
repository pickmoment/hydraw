import { test, expect } from '@playwright/test'
import { setup, save, toolOptions, workspaceOptions } from './canvas-helpers.js'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

async function prepare(page, customize, svg = '') {
  await setup(page, svg)
  const panel = await workspaceOptions(page)
  const toggle = panel.getByLabel('손가락 모드')
  await expect(toggle).not.toBeChecked()
  await toggle.tap()
  await customize?.(panel)
  await panel.getByRole('button', { name: '닫기' }).tap()
  const button = page.locator('#finger-draw')
  await expect(button).toHaveText('선택')
  await page.locator('#dock [data-action="tool:pen"]').tap()
  const tip = page.locator('#finger-tip')
  const box = await button.boundingBox()
  const hold = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 2 }
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const art = await page.locator('#art').boundingBox()
  return { button, tip, hold, touch, art }
}

test('selection moves the shape under the tip only while the button is held', async ({ page }) => {
  const { button, hold, touch, art } = await prepare(
    page,
    null,
    '<rect x="500" y="350" width="200" height="200" fill="#cc6600"/>',
  )
  await page.keyboard.press('v')
  await expect(button).toHaveText('선택')
  const aim = { x: art.x + art.width / 2, y: art.y + art.height / 2 + 56, id: 1 }
  const end = { ...aim, x: aim.x + 48 }
  const [before] = await save(page)
  await touch('touchStart', aim)
  await expect(page.locator('#overlay [data-handle]')).toHaveCount(0)
  await touch('touchStart', aim, hold)
  await touch('touchMove', end, hold)
  await touch('touchEnd', hold)
  await expect(page.locator('#stage')).not.toHaveClass(/moving-selection/)
  await touch('touchMove', aim)
  await touch('touchEnd')
  const [after] = await save(page)
  expect(((after.m[4] - before.m[4]) * art.width) / 1200).toBeCloseTo(48, 0)
  expect(after.m[5]).toBe(before.m[5])
})

for (const offset of [0, 56]) {
  test(`a selected sketch line offers edit, duplicate and delete with touch offset ${offset}`, async ({
    page,
  }) => {
    const { drag } = await setup(page)
    await page.keyboard.press('b')
    await drag(200, 450, 1000, 450)
    await page.keyboard.press('v')
    if (offset) {
      const panel = await workspaceOptions(page)
      await panel.getByLabel('손가락 모드').tap()
      await panel.locator('.panel-close').tap()
    }
    const art = await page.locator('#art').boundingBox()
    const x = art.x + art.width / 2
    const y = art.y + art.height / 2 + offset
    if (offset) {
      const button = await page.locator('#finger-draw').boundingBox()
      const cdp = await page.context().newCDPSession(page)
      const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
      const aim = { x, y, id: 1 }
      await touch('touchStart', aim)
      await touch('touchStart', aim, { x: button.x + 32, y: button.y + 32, id: 2 })
      await touch('touchEnd')
    } else await page.touchscreen.tap(x, y)
    await expect(page.locator('[data-divider][data-selected]')).toHaveCount(1)
    const bar = page.locator('#selection')
    await expect(bar).toBeInViewport({ ratio: 1 })
    await expect(bar.getByText('겹침 순서')).toBeHidden()
    await bar.getByText('편집').tap()
    await expect(bar).toBeHidden()
    await expect(page.locator('#panel').getByText('선택한 선 따라 그리기')).toBeVisible()
    await page.locator('#panel .panel-close').tap()
    await bar.getByText('복제').tap()
    await expect(page.locator('[data-divider]')).toHaveCount(2)
    await bar.getByText('삭제').tap()
    await expect(page.locator('[data-divider]')).toHaveCount(1)
    await expect(bar).toBeHidden()
  })
}

test('text placement uses the tip and ends aiming when editing begins', async ({ page }) => {
  const { button, tip, hold, touch, art } = await prepare(page)
  await page.keyboard.press('t')
  await page.locator('#panel .panel-close').tap()
  await expect(button).toHaveText('배치')
  const aim = { x: 140, y: 410, id: 1 }
  await touch('touchStart', aim)
  await expect(page.locator('#text-editor')).toHaveCount(0)
  await touch('touchStart', aim, hold)
  await touch('touchEnd', hold)
  await expect(tip).toBeHidden()
  await touch('touchEnd')
  await page.locator('#text-editor').fill('예시')
  const [item] = await save(page)
  expect((item.m[5] * art.height) / 900 + art.y).toBeCloseTo(aim.y - 56, 0)
  await expect(button).toHaveText('선택')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
})

test('touch settings stay in the workspace menu on phone and tablet', async ({ page }, info) => {
  await setup(page)
  await page.keyboard.press('p')
  for (const width of [320, 1024]) {
    await page.setViewportSize({ width, height: 768 })
    const panel = await workspaceOptions(page)
    await expect(page.getByLabel('손가락 모드')).toHaveCount(1)
    if (width === 320) await panel.getByLabel('손가락 모드').tap()
    await expect(panel.getByLabel('손가락 모드')).toBeChecked()
    await expect(panel.locator('.finger-settings .small')).toBeInViewport({ ratio: 1 })
    const distance = panel.getByRole('slider', { name: '표시점 거리' })
    if (width === 320) await distance.press('ArrowRight')
    await expect(distance).toHaveValue('57')
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await page.screenshot({ path: info.outputPath(`workspace-${width}.png`) })
    await panel.locator('.panel-close').tap()
    await expect(page.getByLabel('손가락 모드')).toHaveCount(0)
    await expect(page.locator('#finger-draw')).toBeVisible()
  }
})

test('aiming can pause and resume without connecting strokes or moving the paper', async ({ page }) => {
  const { button, tip, hold, touch, art } = await prepare(page)
  const point = (x) => ({ x, y: 420, id: 1 })
  await touch('touchStart', point(110))
  await touch('touchMove', point(150))
  await expect(tip).toBeVisible()
  expect((await tip.boundingBox()).y).toBeCloseTo(420 - 56, 0)
  await touch('touchStart', point(150), hold)
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await touch('touchMove', point(210), hold)
  await touch('touchEnd', hold)
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await expect(tip).toBeVisible()
  await touch('touchMove', point(260))
  await touch('touchStart', point(260), hold)
  await touch('touchMove', point(300), hold)
  await touch('touchEnd', point(300))
  await expect(tip).toBeHidden()
  await touch('touchEnd')
  expect(await page.locator('#art').boundingBox()).toEqual(art)
  const items = await save(page)
  expect(items).toHaveLength(2)
  for (const [i, [start, end]] of [
    [150, 210],
    [260, 300],
  ].entries()) {
    const { points } = items[i]
    expect(points[0].t).toBe(0)
    expect((points[0].x * art.width) / 1200 + art.x).toBeCloseTo(start, 0)
    expect((points.at(-1).x * art.width) / 1200 + art.x).toBeCloseTo(end, 0)
    for (const p of points) expect((p.y * art.height) / 900 + art.y).toBeCloseTo(364, 0)
  }
  await page.keyboard.press('Control+z')
  expect(await save(page)).toHaveLength(1)
})

test('offset and button side persist, holding first works at zoom, and mouse input stays direct', async ({
  page,
}) => {
  const { hold, touch } = await prepare(page, async (panel) => {
    await panel.getByLabel('표시점 방향').selectOption('270')
    await panel.getByLabel('실행 버튼 위치').selectOption('right')
    await panel.getByLabel('표시점 거리 값').fill('72')
  })
  expect(hold.x).toBeGreaterThan(300)
  await page.reload()
  await page.locator('#dock [data-action="tool:pen"]').tap()
  await page.locator('[data-action=plus]').tap()
  const art = await page.locator('#art').boundingBox()
  await touch('touchStart', hold)
  await touch('touchStart', hold, { x: 230, y: 400, id: 1 })
  await touch('touchEnd')
  await page.mouse.click(230, 400)
  const items = await save(page)
  expect(items).toHaveLength(2)
  expect((items[0].points[0].x * art.width) / 1200 + art.x).toBeCloseTo(158, 0)
  expect((items[1].points[0].x * art.width) / 1200 + art.x).toBeCloseTo(230, 0)
})

test('hover, cancellation and pinch leave no ink or stuck button', async ({ page }) => {
  const { touch, hold, button, tip, art } = await prepare(page)
  const a = { x: 140, y: 390, id: 1 }
  const b = { x: 240, y: 390, id: 3 }
  await touch('touchStart', a)
  await touch('touchMove', { ...a, x: 220 })
  await touch('touchEnd')
  await touch('touchStart', a, hold)
  await touch('touchMove', { ...a, x: 200 }, hold)
  await touch('touchCancel')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await expect(tip).toBeHidden()
  await touch('touchStart', a)
  await touch('touchStart', a, b)
  await touch('touchMove', { ...a, x: 90 }, { ...b, x: 300 })
  await touch('touchEnd')
  expect((await page.locator('#art').boundingBox()).width).toBeGreaterThan(art.width * 1.5)
  await expect(tip).toBeHidden()
  expect(await save(page)).toHaveLength(0)
  await page.locator('[data-action=hand]').tap()
  await expect(button).toBeHidden()
  await page.locator('[data-action=hand]').tap()
  await toolOptions(page)
  await expect(page.getByLabel('손가락 모드')).toHaveCount(0)
  await workspaceOptions(page)
  await expect(page.getByLabel('손가락 모드')).toBeChecked()
  await page.getByLabel('손가락 모드').tap()
  await page.locator('#panel .panel-close').tap()
  await expect(button).toBeHidden()
  await page.touchscreen.tap(200, 380)
  expect(await save(page)).toHaveLength(1)
})

test('a held button supports separate taps and the eraser targets the same offset', async ({ page }) => {
  const { touch, hold, tip, button, art } = await prepare(page)
  const a = { x: 144, y: 378, id: 1 }
  // Aim from the workspace margin to reach the bottom edge.
  const b = { x: 240, y: art.y + art.height + 40, id: 3 }
  await touch('touchStart', hold)
  for (const point of [a, b]) {
    await touch('touchStart', hold, point)
    await touch('touchEnd', point)
  }
  await touch('touchEnd')
  expect(await save(page)).toHaveLength(2)
  await page.locator('#dock [data-action="tool:eraser"]').tap()
  await page.touchscreen.tap(a.x, a.y)
  expect(await save(page)).toHaveLength(2)
  await touch('touchStart', a)
  await expect(tip).toHaveClass(/brush/)
  await touch('touchStart', a, hold)
  await touch('touchEnd')
  const items = await save(page)
  expect(items).toHaveLength(1)
  expect((items[0].points[0].x * art.width) / 1200 + art.x).toBeCloseTo(b.x, 0)
  await page.locator('#dock [data-action="tool:transform"]').tap()
  await expect(button).toBeVisible()
  await expect(button).toHaveText('선택')
})
