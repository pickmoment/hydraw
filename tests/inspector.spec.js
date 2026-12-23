import { test, expect } from '@playwright/test'
import { setup, save } from './canvas-helpers.js'

test('shape brush label fits the toolbar and opens the matching options', async ({ page }) => {
  await page.goto('/')
  const brush = page.locator('#dock').getByRole('button', { name: '도형 브러시', exact: true })
  await brush.click()
  await expect(page.locator('#quick h2')).toHaveText('도형 브러시')
  for (const width of [1440, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    const label = await brush.locator('span').boundingBox()
    expect(label.width).toBeLessThanOrEqual((await brush.boundingBox()).width)
  }
  await brush.click()
  await expect(page.locator('#panel h2')).toHaveText('도형 브러시')
})

test('guide opens a fresh additive blob exercise and undo brings back the artwork', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-action="tool:blob"]').click()
  await page.locator('#quick').getByText('깎기').click()
  await page.locator('#quick').getByText('사각형').click()
  await page.locator('#utility [data-action=help]').click()
  await page.locator('[data-action=mission]').click()
  await expect(page.locator('#quick .segment .active')).toHaveText(['원', '합치기'])
  await page.locator('[data-action=undo]').click()
  await expect(page.locator('#top .title')).toHaveText('해안의 오후')
})

test('new drawing shortcut offers file opening independently of size', async ({ page }) => {
  await page.goto('/')
  await page.locator('.new-art').click()
  await expect(page.locator('.gallery canvas')).toHaveCount(5)
  await page.locator('#canvasWidth').fill('0')
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('.gallery').getByText('파일 열기').click(),
  ])
  await expect(page.locator('#modal')).toBeHidden()
  await chooser.setFiles([])
})

test('narrow desktop inspector keeps controls inside the available width', async ({ page }, info) => {
  await page.setViewportSize({ width: 900, height: 600 })
  await page.goto('/')
  const inspector = page.locator('#inspector')
  for (const tool of ['pen', 'blob', 'transform', 'fill', 'eraser', 'text']) {
    await page.locator('[data-action="tool:' + tool + '"]').click()
    if (tool === 'text') {
      await page.locator('.font-picker summary').click()
    }
    await page.screenshot({ path: info.outputPath(tool + '.png') })
    expect
      .soft(await inspector.evaluate((el) => el.scrollWidth - el.clientWidth), tool)
      .toBeLessThanOrEqual(1)
  }
  for (const key of ['layers', 'style', 'sym', 'color']) {
    await page
      .locator('[data-action="panel:' + key + '"]')
      .last()
      .click()
    await page.screenshot({ path: info.outputPath(key + '.png') })
    expect
      .soft(await inspector.evaluate((el) => el.scrollWidth - el.clientWidth), key)
      .toBeLessThanOrEqual(1)
  }
})

test('quick controls update both the preview and the next stroke', async ({ page }) => {
  const { drag } = await setup(page)
  await page.keyboard.press('p')
  const hex = page.locator('#quickHex')
  const firstColor = await page.locator('#colors .swatch').first().getAttribute('title')
  await hex.fill('#DD2244')
  await hex.press('Enter')
  await expect(page.locator('#swash path')).toHaveAttribute('fill', '#DD2244')
  await expect(page.locator('#colors .swatch').first()).toHaveAttribute('title', firstColor)
  await page.locator('#tone').click({ position: { x: 105, y: 38 } })
  const selected = await hex.inputValue()
  expect(selected).not.toBe('#DD2244')
  await page.locator('#hue').press('Home')
  const finalColor = await hex.inputValue()
  expect(finalColor).not.toBe(selected)
  await page.locator('#quick').getByText('붓펜', { exact: true }).click()
  await expect(page.locator('#swash path')).toHaveAttribute('fill', finalColor.toLowerCase())
  await drag(140, 200, 610, 300)
  const items = await save(page)
  expect(items).toHaveLength(1)
  expect(items[0]).toMatchObject({ tip: 'taper', fill: finalColor.toLowerCase() })
})

test('hand pans without drawing, and collapsing the inspector increases usable width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 800 })
  const { drag } = await setup(page)
  const hand = page.locator('[data-action=hand]')
  const paper = page.locator('#paper')
  const original = await paper.boundingBox()
  await hand.click()
  await drag(320, 420, 520, 420)
  expect((await paper.boundingBox()).x).toBeGreaterThan(original.x + 60)
  await page.keyboard.press('Escape')
  await expect(hand).toHaveAttribute('aria-pressed', 'false')
  expect(await save(page)).toHaveLength(0)
  const collapse = page.locator('[data-action=inspector]')
  await collapse.click()
  await expect(page.locator('#picker')).toBeHidden()
  expect((await paper.boundingBox()).width).toBeGreaterThan(original.width)
  await collapse.click()
  await expect(page.locator('#picker')).toBeVisible()
  expect((await paper.boundingBox()).width).toBeCloseTo(original.width)
})

test('layer shortcuts manage visibility and scrolling stays inside the list', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const list = page.locator('#layerList')
  await expect(list.locator('.mini-layer')).not.toHaveCount(0)
  const count = await list.locator('.mini-layer').count()
  await list.getByTitle('레이어 추가').click()
  await expect(list.locator('.mini-layer')).toHaveCount(count + 1)
  const current = list.locator('.current')
  await current.getByTitle('레이어 숨김').click()
  await current.getByTitle('레이어 표시').click()
  const zoom = await page.locator('.pct').textContent()
  const stack = list.locator('.layer-stack')
  await stack.hover()
  await page.mouse.wheel(0, 240)
  await expect.poll(() => stack.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await expect(page.locator('.pct')).toHaveText(zoom)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await expect(list.locator('.mini-layer')).toHaveCount(count)
})

test('compact portrait and landscape keep settings reachable without covering tools', async ({
  page,
}, info) => {
  await page.goto('/')
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    const dock = page.locator('#dock')
    const colors = await page.locator('#colors').boundingBox()
    const paper = await page.locator('#paper').boundingBox()
    const toolbar = await dock.boundingBox()
    expect(paper.y + paper.height).toBeLessThan(toolbar.y)
    expect(colors.y + colors.height < paper.y || colors.y > paper.y + paper.height).toBe(true)
    await dock.locator('.tool.active').click()
    await expect(page.locator('#panel')).toBeVisible()
    const panel = await page.locator('#panel').boundingBox()
    await expect(page.locator('#panel')).toHaveCSS('overflow-y', 'auto')
    expect(panel.y + panel.height).toBeLessThan(toolbar.y)
    await page.screenshot({ path: info.outputPath(width + '-settings.png') })
    await page.locator('#panel').getByTitle('닫기').click()
  }
})
