import { test, expect } from '@playwright/test'
import { setup, save, workspaceOptions, savedProject, openProjectFile } from './canvas-helpers.js'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
const shape = '<rect x="360" y="300" width="480" height="300" fill="#ffaa00"/>'

async function prepare(page, svg = '') {
  await setup(page, svg)
  const hud = page.locator('#touch-hud')
  const art = await page.locator('#art').boundingBox()
  const point = { x: art.x + art.width / 2, y: art.y + art.height / 2, id: 1 }
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  return { hud, point, art, touch }
}

test('direct touch shows current settings and compacts while drawing, then returns to idle', async ({
  page,
}) => {
  const { hud, art, touch } = await prepare(page)
  await page.keyboard.press('p')
  await expect(hud).toHaveAttribute('data-phase', 'idle')
  await expect(hud).toContainText(/기본 펜.*12 px.*100%.*#/)
  await expect(hud).toHaveCSS('pointer-events', 'none')
  for (const x of [art.x + 2, art.x + art.width - 2]) {
    for (const y of [art.y + 2, art.y + art.height - 2]) {
      await touch('touchStart', { x, y, id: 1 })
      await expect(hud).toHaveAttribute('data-phase', 'contact')
      await expect(hud).toBeInViewport({ ratio: 1 })
      const box = await hud.boundingBox()
      expect(box.y + box.height < y - 40 || box.y > y + 40).toBeTruthy()
      await touch('touchMove', { x: 160, y: 360, id: 1 })
      await expect(hud).toHaveAttribute('data-phase', 'drawing')
      await touch('touchCancel')
      await expect(hud).toHaveAttribute('data-phase', 'idle')
    }
  }
  expect(await save(page)).toHaveLength(0)
})

test('offset fill preview is read-only, uses the aim position and clears on button, lift and pinch', async ({
  page,
}) => {
  const { hud, point, art, touch } = await prepare(page, shape)
  await page.keyboard.press('f')
  const before = await save(page)
  await workspaceOptions(page)
  await page.getByLabel('손가락 모드').tap()
  await page.locator('#panel .panel-close').tap()
  const box = await page.locator('#finger-draw').boundingBox()
  const button = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 2 }
  const aim = { ...point, y: point.y + 56 }
  const outline = page.locator('[data-fill-preview-area]')
  await touch('touchStart', aim)
  await expect(hud).toHaveAttribute('data-phase', 'aim')
  await expect(outline).toHaveCount(1)
  await expect(hud).toContainText('영역 미리보기')
  await expect(hud).toContainText('#FFAA00')
  await expect(hud).toContainText('재료 기본')
  await expect(hud).toContainText('화풍 기본')
  await expect(hud).toContainText('밑그림 + 그림')
  const label = await hud.boundingBox()
  expect(label.y + label.height).toBeLessThan(art.y)
  await touch('touchMove', { ...aim, y: art.y + 8 })
  await expect(hud).toContainText('그림 밖')
  await expect(outline).toHaveCount(0)
  await touch('touchEnd')
  await expect(hud).toHaveAttribute('data-phase', 'idle')
  expect(await save(page)).toEqual(before)
  await touch('touchStart', aim)
  await touch('touchStart', aim, { ...point, x: 280, id: 3 })
  await expect(hud).toBeHidden()
  await touch('touchEnd')
  await page.waitForTimeout(320)
  await expect(outline).toHaveCount(0)
  expect(await save(page)).toEqual(before)
  await touch('touchStart', aim)
  await expect(outline).toHaveCount(1)
  await touch('touchStart', aim, button)
  await expect(outline).toHaveCount(0)
  await expect(hud).toHaveAttribute('data-phase', 'drawing')
  await touch('touchEnd', button)
  await expect(hud).toHaveAttribute('data-phase', 'aim')
  await expect(outline).toHaveCount(1)
  await touch('touchEnd')
  await expect(outline).toHaveCount(0)
  expect(await save(page)).not.toEqual(before)
})

test('locked layers and empty targets warn before drawing and a cancelled aim does not edit', async ({
  page,
}) => {
  const { hud, point, touch } = await prepare(page)
  await page.keyboard.press('r')
  await workspaceOptions(page)
  await page.getByLabel('손가락 모드').tap()
  await page.locator('#panel .panel-close').tap()
  await touch('touchStart', point)
  await expect(hud).toContainText('색 면 없음')
  await touch('touchCancel')
  await expect(hud).not.toContainText('색 면 없음')
  await page.locator('#side .layer-button').tap()
  await page.locator('#panel .current').getByRole('button', { name: '레이어 잠금' }).tap()
  await page.locator('#panel .panel-close').tap()
  await touch('touchStart', point)
  await expect(hud).toContainText('레이어 잠김')
  await touch('touchEnd')
  expect(await save(page)).toHaveLength(0)
})

test('fixed placement persists in direct mode and brush, eraser and sketch use the correct settings', async ({
  page,
}) => {
  const { hud, point, touch } = await prepare(page)
  await page.keyboard.press('r')
  await workspaceOptions(page)
  await page.getByLabel('상태 설명 위치').selectOption('fixed')
  await page.locator('#panel .panel-close').tap()
  await page.reload()
  const paint = page.locator('#dock [data-action="tool:fill"]')
  await paint.tap()
  await paint.tap()
  await page.locator('#panel [data-action="paintMode:touch"]').tap()
  await expect(paint).toHaveAttribute('aria-pressed', 'true')
  await page.locator('#panel .panel-close').tap()
  await expect(hud).toContainText('강도 50%')
  const idle = await hud.boundingBox()
  await touch('touchStart', point)
  await expect(hud).toContainText('채색 재료')
  expect((await hud.boundingBox()).y).toEqual(idle.y)
  await expect(page.locator('#touch-range')).toBeVisible()
  await touch('touchEnd')
  await expect(page.locator('#touch-range')).toBeHidden()
  await page.keyboard.press('e')
  await touch('touchStart', point)
  await expect(hud).toContainText('부분 지우기 · 48 px')
  await expect(page.locator('#touch-range')).toBeVisible()
  await touch('touchCancel')
  await page.keyboard.press('b')
  await expect(hud).toContainText('자유곡선')
  await expect(hud).toContainText('자동 맞춤')
  await page.setViewportSize({ width: 568, height: 320 })
  await expect(hud).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('v')
  await expect(hud).toBeHidden()
})

test('direct touch long press is preview-only and a short tap applies the fill', async ({ page }) => {
  const { hud, point, touch } = await prepare(page, shape)
  await page.keyboard.press('f')
  const before = await save(page)
  await touch('touchStart', point)
  await expect(hud).toHaveAttribute('data-phase', 'contact')
  await expect(page.locator('[data-fill-preview-area]')).toHaveCount(1)
  await expect(hud).toContainText('영역 미리보기')
  await touch('touchEnd')
  await expect(page.locator('[data-fill-preview-area]')).toHaveCount(0)
  expect(await save(page)).toEqual(before)
  await page.touchscreen.tap(point.x, point.y)
  expect(await save(page)).not.toEqual(before)
})

test('idle sketch aim previews snapping at the offset point without adding a divider', async ({
  page,
}) => {
  const { hud, point, touch } = await prepare(page)
  const { data } = await savedProject(page)
  const dividers = ['M600 450H940']
  data.records[data.index].frame.layers[0].dividers = dividers
  await openProjectFile(page, data)
  await page.keyboard.press('b')
  await workspaceOptions(page)
  await page.getByLabel('손가락 모드').tap()
  await page.locator('#panel .panel-close').tap()
  await touch('touchStart', { ...point, y: point.y + 56 })
  await expect(hud).toContainText('선에 맞춤')
  await touch('touchMove', point)
  await expect(hud).not.toContainText('선에 맞춤')
  await touch('touchEnd')
  expect((await savedProject(page)).layers[0].dividers).toEqual(dividers)
})
