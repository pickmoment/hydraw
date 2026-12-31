import { expect, test } from '@playwright/test'
import { downloadText } from './canvas-helpers.js'

async function launch(page) {
  await page.goto('/')
  await page.locator('#top [data-action=comic]').click()
  await page.locator('.toon-head .title').click()
  await page.locator('.toon-menu [data-cmd=home]').click()
  await expect(page.locator('.toon-welcome')).toBeVisible()
}

const command = (page, cmd) => page.locator(`[data-cmd="${cmd}"]:visible`).first().click()
const save = async (page) => JSON.parse(await downloadText(page, () => command(page, 'save')))

test('comic demo opens from the workspace navigation with four editable illustrated panels', async ({
  page,
}) => {
  await launch(page)
  await command(page, 'demo')
  await expect(page.locator('.toon-canvas')).toBeVisible()
  const book = await save(page)
  const panels = book.pages.flatMap((p) => p.panels)
  expect(panels).toHaveLength(4)
  for (const panel of panels) {
    const actor = panel.items.find((i) => i.type === 'actor')
    const speech = panel.items.find((i) => i.type === 'bubble')
    expect(speech.target).toBe(actor.id)
  }
  expect(panels[0].background.scene).toBe('침실')
  expect(panels[2].items.some((i) => i.effect === '집중선')).toBe(true)
  await page.locator('.toon-layers button').filter({ hasText: '5분만 더' }).click()
  await expect(page.locator('.speech-text')).toHaveValue(/5분만 더/)
  await command(page, 'drawing')
  await expect(page.locator('.toon-canvas')).toHaveCount(0)
  await expect(page.locator('#top .title')).toHaveText('해안의 오후')
})

test('comic lettering and page edits survive undo, preview, library navigation and reload', async ({
  page,
}) => {
  await launch(page)
  await page.locator('.toon-welcome .toon-title').fill('모모의 하루')
  await command(page, 'new')
  await command(page, 'bubble')
  const line = '오늘은 일찍 일어났어!'
  await page.locator('.speech-text').fill(line)
  await page.getByLabel('말풍선 모양').selectOption('thought')
  await page.getByRole('button', { name: '스타일 저장', exact: true }).click()
  await page.getByLabel('말풍선 모양').selectOption('caption')
  await page.getByRole('button', { name: '스타일 적용', exact: true }).click()
  await expect(page.getByLabel('말풍선 모양')).toHaveValue('thought')
  await expect(page.locator('.speech-text')).toHaveValue(line)
  await command(page, 'add')
  const prev = page.locator('.toon-footer [data-cmd=prev]')
  const next = page.locator('.toon-footer [data-cmd=next]')
  await expect(prev).toBeEnabled()
  await command(page, 'undo')
  await expect(prev).toBeDisabled()
  await expect(next).toBeDisabled()
  await command(page, 'redo')
  await expect(prev).toBeEnabled()
  await prev.click()
  await expect(page.locator('.toon-layers')).toContainText(line)
  await next.click()
  await expect(page.locator('.toon-layers')).not.toContainText(line)
  await command(page, 'preview')
  const reader = page.locator('.comic-publisher')
  await expect(reader.locator('.pub-navigation span')).toHaveText('2 / 2')
  await reader.getByRole('button', { name: '이전 페이지' }).click()
  await expect(reader.locator('[data-page="0"] canvas')).toBeVisible()
  await reader.locator('[data-close]').click()
  await command(page, 'menu')
  await command(page, 'home')
  await expect(page.locator('.toon-books')).toContainText('모모의 하루')
  await launch(page)
  await page.locator('.toon-books [data-open]').filter({ hasText: '모모의 하루' }).click()
  const book = await save(page)
  expect(book.pages).toHaveLength(2)
  expect(book.pages[0].panels[0].items[0]).toMatchObject({
    type: 'bubble',
    text: line,
    style: 'thought',
  })
})

test('compact comic tools stay below the page and drawers keep the editor open', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await launch(page)
  await command(page, 'new')
  const footer = page.locator('.toon-footer')
  const drawer = page.locator('.toon-pages')
  const tools = page.locator('.toon-tools')
  await expect(drawer).toBeHidden()
  await expect(page.locator('.toon-side')).toBeHidden()
  await expect(tools.locator('button')).toHaveCount(10)
  expect((await tools.boundingBox()).y).toBeGreaterThan((await footer.boundingBox()).y)
  for (const element of [tools, footer, page.locator('.toon-head')])
    expect(await element.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await command(page, 'pages')
  await expect(drawer).toBeVisible()
  await drawer.locator('[data-cmd=add]').click()
  await expect(footer.locator('> span')).toHaveText('2 / 2')
  await command(page, 'pages')
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(footer.locator('[data-cmd=pages]')).toBeFocused()
  await command(page, 'frames')
  await expect(page.locator('.toon-side')).toBeVisible()
  await command(page, 'options')
  await expect(page.locator('.toon-side')).toBeHidden()
  await page.keyboard.press('b')
  await expect(page.locator('#dock .tool.active')).toHaveText('밑그림')
  await page.locator('.comic-return [data-action=comicCancel]').click()
  await expect(tools).toBeVisible()
})

test('mobile webtoon accepts a custom width and previews its scenes as a continuous scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await launch(page)
  await page.locator('.toon-formats button').filter({ hasText: '스크롤 웹툰' }).click()
  await page.getByLabel('웹툰 가로 폭').fill('720')
  await command(page, 'new')
  await expect(page.locator('.toon-overlay')).toBeVisible()
  await command(page, 'insert')
  await command(page, 'script')
  await page.locator('.toon-script').fill('# 1컷\n모모: 준비됐어?\n# 2컷\n토리: 가자!')
  await command(page, 'compose')
  await expect(page.locator('.toon-script')).toBeHidden()
  await command(page, 'preview')
  const reader = page.locator('.comic-publisher')
  await expect(reader.locator('[data-reading=scroll]')).toHaveAttribute('aria-pressed', 'true')
  await expect(reader.locator('[data-page="1"]')).toBeAttached()
  await expect(reader.locator('.pub-viewport canvas').first()).toBeVisible()
  await reader.locator('[data-view=export]').click()
  await expect(reader.locator('select[name=scope]')).toHaveValue('strip')
  await expect(reader.locator('.pub-count')).toContainText('720px')
})
