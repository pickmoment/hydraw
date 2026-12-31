import { test, expect } from '@playwright/test'
import { openGallery, setup, save, toolOptions } from './canvas-helpers.js'

test('sketch tool label fits the toolbar and opens the matching options', async ({ page }) => {
  await page.goto('/')
  const sketch = page.locator('#dock').getByRole('button', { name: '밑그림', exact: true })
  await expect(page.locator('#dock .tool span')).toHaveText([
    '선택',
    '밑그림',
    '펜',
    '채색',
    '텍스트',
    '화실',
    '지우개',
  ])
  await sketch.click()
  await expect(page.locator('#panel')).toBeHidden()
  for (const width of [1440, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    const label = await sketch.locator('span').boundingBox()
    expect(label.width).toBeLessThanOrEqual((await sketch.boundingBox()).width)
  }
  await sketch.click()
  await expect(page.locator('#panel h2')).toHaveText('밑그림')
})

test('coloring groups fill and grain while keeping both shortcuts', async ({ page }) => {
  await setup(page)
  const mode = page.getByRole('group', { name: '채색 도구' })
  const dock = page.locator('#dock .tool.active')
  await page.keyboard.press('r')
  await expect(dock).toHaveText('채색')
  await expect(page.locator('#properties h2')).toHaveText('채색')
  await expect(mode.locator('.active')).toHaveText('붓결')
  await mode.getByRole('button', { name: '채우기' }).click()
  await expect(mode.locator('.active')).toHaveText('채우기')
  await mode.getByRole('button', { name: '붓결' }).click()
  await expect(page.locator('.touch-preview')).toBeVisible()
  await page.keyboard.press('f')
  await expect(mode.locator('.active')).toHaveText('채우기')
  await expect(dock).toHaveText('채색')
})

test('the docked rail spans the workspace and the adjacent gutter supports panning', async ({
  page,
}) => {
  await setup(page)
  const rail = await page.locator('#rail').boundingBox()
  const stage = await page.locator('#stage').boundingBox()
  expect(rail.y).toBe(stage.y)
  expect(rail.height).toBe(stage.height)
  const x = rail.x + rail.width + 10
  const y = rail.y + rail.height / 2
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, { x, y })).toBe('stage')

  const paper = page.locator('#paper')
  const before = await paper.boundingBox()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 56, y, { steps: 4 })
  await page.mouse.up()
  expect((await paper.boundingBox()).x - before.x).toBeCloseTo(56)
})

test('guide opens the parts panel without changing the drawing', async ({ page }) => {
  await page.goto('/')
  await page.locator('#utility [data-action=help]').click()
  await page.locator('#modal [data-action=parts]').click()
  await expect(page.locator('#part-library')).toBeVisible()
  await expect(page.locator('#modal')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('#part-library')).toBeHidden()
  await expect(page.locator('#top .title')).toHaveText('해안의 오후')
})

test('new drawing shortcut offers file opening independently of size', async ({ page }) => {
  await page.goto('/')
  await openGallery(page)
  await expect(page.locator('#part-library')).toBeHidden()
  await expect(page.locator('.launcher-create canvas')).toHaveCount(5)
  await page.locator('#canvasWidth').fill('0')
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: '프로젝트 열기' }).click(),
  ])
  await chooser.setFiles([])
  await expect(page.locator('#modal')).toBeVisible()
  await expect(page.locator('#canvasWidth')).toHaveValue('0')
})

test('narrow desktop settings keep controls inside the available width', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 })
  await page.goto('/')
  const panel = page.locator('#panel')
  for (const tool of ['pen', 'sketch', 'transform', 'fill', 'touch', 'eraser', 'text']) {
    if (tool === 'touch') await panel.locator('[data-action="paintMode:touch"]').click()
    else await page.locator('[data-action="tool:' + tool + '"]').click()
    await toolOptions(page)
    if (tool === 'text') {
      await page.locator('.font-picker summary').click()
    }
    expect
      .soft(await panel.evaluate((el) => el.scrollWidth - el.clientWidth), tool)
      .toBeLessThanOrEqual(1)
  }
  for (const key of ['layers', 'board', 'sym', 'color']) {
    await page
      .locator('[data-action="panel:' + key + '"]')
      .last()
      .click()
    expect
      .soft(await panel.evaluate((el) => el.scrollWidth - el.clientWidth), key)
      .toBeLessThanOrEqual(1)
  }
})

test('color and pen controls update both the cursor and the next stroke', async ({ page }) => {
  const { drag } = await setup(page)
  await page.keyboard.press('p')
  await page.locator('[data-action="panel:color"]').click()
  const hex = page.locator('#hex')
  const firstColor = await page.locator('#colors .swatch').first().getAttribute('title')
  await hex.fill('#DD2244')
  await hex.press('Tab')
  await expect(page.locator('#colors .swatch').first()).toHaveAttribute('title', firstColor)
  await page.locator('#panel').getByRole('slider', { name: '색상', exact: true }).press('Home')
  const finalColor = await hex.inputValue()
  expect(finalColor).not.toBe('#DD2244')
  await toolOptions(page)
  await page.locator('#panel').getByText('붓펜', { exact: true }).click()
  await page.locator('#panel').getByTitle('닫기').click()
  const art = await page.locator('#art').boundingBox()
  await page.mouse.move(art.x + art.width / 2, art.y + art.height / 2)
  await expect(page.locator('.pen-cursor-ink')).toHaveAttribute('fill', finalColor.toLowerCase())
  await drag(140, 200, 610, 300)
  const items = await save(page)
  expect(items).toHaveLength(1)
  expect(items[0]).toMatchObject({ tip: 'taper', fill: finalColor.toLowerCase() })
})

test('hand pans without drawing and full view reclaims the header height', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 720 })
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
  const fullView = page.getByRole('button', { name: '전체 보기', exact: true })
  await expect(page.getByRole('button', { name: '속성 패널 고정' })).toHaveCount(0)
  await fullView.click()
  await expect(fullView).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#top')).toBeHidden()
  expect((await page.locator('#stage').boundingBox()).y).toBe(0)
  expect((await paper.boundingBox()).width).toBeGreaterThan(original.width)
  await expect(page.locator('#dock')).toBeVisible()
  await fullView.click()
  await expect(fullView).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#top')).toBeVisible()
  expect((await paper.boundingBox()).width).toBeCloseTo(original.width)
})

test('layer settings manage visibility and scrolling stays inside the panel', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 })
  await page.goto('/')
  await page.locator('[data-action="panel:layers"]').click()
  const list = page.locator('#panel')
  await expect(list.locator('.layerRow')).not.toHaveCount(0)
  const count = await list.locator('.layerRow').count()
  await list.getByTitle('새 레이어').click()
  await expect(list.locator('.layerRow')).toHaveCount(count + 1)
  const current = list.locator('.current')
  await current.getByTitle('숨기기').click()
  await current.getByTitle('보이기').click()
  const zoom = await page.locator('.pct').textContent()
  await list.hover()
  await page.mouse.wheel(0, 240)
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await expect(page.locator('.pct')).toHaveText(zoom)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await expect(list.locator('.layerRow')).toHaveCount(count)
})

test('the layer button keeps the selected layer through tool changes and rename', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page)
  const label = page.locator('[data-action="panel:layers"]')
  await expect(label.locator('span')).toHaveText('레이어 1개')
  await expect(label).toHaveAccessibleName('레이어 1개 · 레이어 1')
  await page.locator('[data-action="tool:fill"]').click()
  await expect(label).toHaveAccessibleName('레이어 1개 · 레이어 1')
  await page.locator('[data-action="panel:layers"]').click()
  const panel = page.locator('#panel')
  await expect(panel.getByTitle('레이어 삭제')).toBeDisabled()
  await panel.getByTitle('새 레이어').click()
  await expect(label).toHaveAccessibleName('레이어 2개 · 레이어 2')
  await panel.getByTitle('이름 변경').click()
  await page.getByRole('textbox', { name: '이름', exact: true }).fill('스케치')
  await page.getByRole('button', { name: '확인', exact: true }).click()
  await expect(label).toHaveAccessibleName('레이어 2개 · 스케치')
  await page.keyboard.press('Control+z')
  await expect(label).toHaveAccessibleName('레이어 2개 · 레이어 2')
})

test('pressing the active tool opens details without changing the drawing area', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#dock .active')).toBeVisible()
  for (const [width, height] of [
    [1440, 900],
    [900, 600],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height })
    await page.keyboard.press('p')
    const art = page.locator('#art')
    // The CSS breakpoint can change before the resize handler refits the artwork.
    await expect(art).toBeInViewport({ ratio: 1 })
    const before = await art.boundingBox()
    const dock = page.locator('#workspace-controls')
    const settings = page.locator('#dock .tool.active')
    await expect(dock.getByRole('button', { name: '색상 만들기' })).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#side .layer-button')).toBeVisible()
    await expect(dock.getByRole('button', { name: '도구 설정' })).toHaveCount(0)
    await expect(page.locator('#panel')).toBeHidden()
    await settings.press('Enter')
    await expect(settings).toBeFocused()
    await expect(settings).toHaveAttribute('aria-expanded', 'true')
    const panel = page.locator('#panel')
    await expect(panel.getByRole('slider', { name: '굵기', exact: true })).toBeVisible()
    const button = await settings.boundingBox()
    const popup = await panel.boundingBox()
    if (width >= 900) {
      expect(popup.x).toBeGreaterThan(before.x + before.width)
      expect(popup.x + popup.width).toBeCloseTo(width)
      const palette = await dock.boundingBox()
      expect(popup.y).toBeCloseTo(palette.y + palette.height, 0)
    } else {
      expect(popup.y + popup.height).toBeLessThan(button.y)
      expect(popup.x).toBeLessThan(button.x + button.width / 2)
      expect(popup.x + popup.width).toBeGreaterThan(button.x + button.width / 2)
    }
    await expect(panel.getByRole('slider', { name: '필압 감도' })).toBeHidden()
    await panel.getByText('세부 설정', { exact: true }).click()
    await expect(panel.getByRole('slider', { name: '필압 감도' })).toBeVisible()
    const expanded = await panel.boundingBox()
    if (width >= 900) expect(expanded).toEqual(popup)
    else expect(expanded.height).toBeGreaterThan(popup.height)
    expect(expanded.y + expanded.height).toBeLessThanOrEqual(height)
    await panel.getByText('세부 설정', { exact: true }).click()
    await expect(panel.getByRole('slider', { name: '필압 감도' })).toBeHidden()
    expect(await art.boundingBox()).toEqual(before)
    await settings.press('Enter')
    await expect(settings).toHaveAttribute('aria-expanded', 'false')
    await expect(panel).toBeHidden()
    expect(await art.boundingBox()).toEqual(before)
  }
})

test('expanded settings scroll below the fixed palette', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 })
  await page.goto('/')
  await page.locator('[data-action="tool:pen"]').click()
  await toolOptions(page)
  const panel = page.locator('#panel')
  const summary = panel.getByText('세부 설정', { exact: true })
  const compact = await panel.boundingBox()
  const controls = await page.locator('#workspace-controls').boundingBox()

  const initial = await panel.evaluate((el) => el.scrollHeight)
  await summary.click()
  expect(await panel.boundingBox()).toEqual(compact)
  expect(controls.y + controls.height).toBeCloseTo(compact.y, 0)
  expect(await panel.evaluate((el) => el.scrollHeight)).toBeGreaterThan(initial)
  await panel.getByRole('slider', { name: '거칠기' }).scrollIntoViewIfNeeded()
  await expect(panel.getByRole('slider', { name: '거칠기' })).toBeInViewport()
  expect(await page.locator('#workspace-controls').boundingBox()).toEqual(controls)

  await summary.click()
  await expect.poll(() => panel.boundingBox()).toEqual(compact)
})

test('compact portrait and landscape keep settings reachable without covering tools', async ({
  page,
}) => {
  await page.goto('/')
  await page.locator('#dock .tool.active').click()
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    const dock = page.locator('#dock')
    await expect(page.locator('#paper')).toBeInViewport({ ratio: 1 })
    const colors = await page.locator('#colors').boundingBox()
    const paper = await page.locator('#paper').boundingBox()
    const toolbar = await dock.boundingBox()
    expect(paper.y + paper.height).toBeLessThan(toolbar.y)
    expect(colors.y + colors.height < paper.y || colors.y > paper.y + paper.height).toBe(true)
    await expect(page.locator('#panel')).toBeVisible()
    const panel = await page.locator('#panel').boundingBox()
    const active = await dock.locator('.tool.active').boundingBox()
    await expect(page.locator('#panel')).toHaveCSS('overflow-y', 'auto')
    expect(panel.y + panel.height).toBeLessThan(toolbar.y)
    expect(panel.x).toBeLessThan(active.x + active.width / 2)
    expect(panel.x + panel.width).toBeGreaterThan(active.x + active.width / 2)
  }
  await page.locator('#panel').getByTitle('닫기').click()
})
