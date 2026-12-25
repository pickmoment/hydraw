import { test, expect } from '@playwright/test'
import { setup, save, toolOptions } from './canvas-helpers.js'

const shape = '<rect x="100" y="20" width="500" height="400" fill="#dd3322"/>'

test.describe('floating settings', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('tapping the canvas dismisses each panel without drawing or changing the pen', async ({
    page,
  }) => {
    await setup(page)
    await page.keyboard.press('p')
    // Leave the top of the paper accessible above the tallest panel.
    await page.locator('[data-action=plus]').click()
    await page.locator('[data-action=plus]').click()
    const art = page.locator('#art')
    const tap = () => art.tap({ position: { x: 80, y: 12 } })
    for (const key of ['tool', 'color', 'board', 'sym', 'layers']) {
      await page.locator(`[data-action="panel:${key}"]:visible`).tap()
      await expect(page.locator('#panel')).toBeVisible()
      await tap()
      await expect(page.locator('#panel')).toBeHidden()
      await expect(page.locator('#dock .active')).toHaveText('스마트 펜')
    }
    expect(await save(page)).toEqual([])
    await tap()
    expect(await save(page)).toHaveLength(1)
  })

  test('a mouse click preserves the selection, fill and object under the eraser', async ({ page }) => {
    const { click } = await setup(page, shape)
    const original = await save(page)
    await click(300, 100)
    await toolOptions(page)
    await click(900, 80)
    await expect(page.locator('#panel')).toBeHidden()
    await expect(page.locator('#overlay [data-handle=scale]')).toHaveCount(4)

    await page.keyboard.press('f')
    await toolOptions(page)
    await click(300, 80)
    await expect(page.locator('#panel')).toBeHidden()
    await page.keyboard.press('e')
    await toolOptions(page)
    await page.getByRole('button', { name: '도형 지우기' }).click()
    await click(300, 80)
    await expect(page.locator('#panel')).toBeHidden()
    expect(await save(page)).toEqual(original)
    await click(300, 80)
    expect(await save(page)).toEqual([])
  })

  test('placing text and sampling a color take one tap, dismissing the palette keeps the draft', async ({
    page,
  }) => {
    await setup(page, shape)
    await page.keyboard.press('t')
    const art = page.locator('#art')
    await art.tap({ position: { x: 100, y: 60 } })
    const field = page.locator('#text-editor')
    await field.fill('색상')
    const palette = page.locator('#colors .rainbow')
    await palette.tap()
    await page.touchscreen.tap(30, (await art.boundingBox()).y - 30)
    await expect(page.locator('#panel')).toBeHidden()
    await expect(field).toBeFocused()
    await expect(field).toHaveValue('색상')
    await palette.tap()
    await page.locator('#panel [data-action=pick]').tap()
    await art.tap({ position: { x: 50, y: 30 } })
    await expect(field).toHaveCSS('color', 'rgb(221, 51, 34)')
  })

  test('a deliberate drag draws from the original press and ignores small movements on a tap', async ({
    page,
  }) => {
    const { drag } = await setup(page)
    await page.keyboard.press('p')
    await toolOptions(page)
    await drag(200, 80, 206, 85)
    await expect(page.locator('#panel')).toBeHidden()
    await toolOptions(page)
    await drag(200, 80, 800, 300)
    await expect(page.locator('#panel')).toBeHidden()
    const items = await save(page)
    expect(items).toHaveLength(1)
    expect(items[0].points[0].x).toBeCloseTo(200, 0)
    expect(items[0].points.at(-1).x).toBeCloseTo(800, 0)
  })

  test('a second finger can start a pinch while dismissing the panel', async ({ page }) => {
    await setup(page)
    await page.keyboard.press('p')
    await toolOptions(page)
    const cdp = await page.context().newCDPSession(page)
    const art = page.locator('#art')
    const before = await art.boundingBox()
    const touch = (type, xs) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: xs.map((x, id) => ({ x, y: before.y + 12, id })),
      })
    await touch('touchStart', [150])
    await touch('touchStart', [150, 240])
    await touch('touchMove', [100, 290])
    await touch('touchEnd', [])
    await expect(page.locator('#panel')).toBeHidden()
    expect((await art.boundingBox()).width).toBeGreaterThan(before.width * 1.5)
    expect(await save(page)).toEqual([])
  })
})

test('the desktop inspector keeps tool and layer controls open while drawing dots', async ({ page }) => {
  const { click } = await setup(page)
  await page.keyboard.press('p')
  await toolOptions(page)
  await click(200, 200)
  await expect(page.locator('#panel')).toBeVisible()
  await page.locator('#side .layer-button').click()
  await expect(page.locator('#properties')).toBeHidden()
  await click(600, 400)
  await expect(page.locator('#panel')).toBeVisible()
  await expect(page.locator('#panel .layerRow').first()).toBeVisible()
  expect(await save(page)).toHaveLength(2)
})
