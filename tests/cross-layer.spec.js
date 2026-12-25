import { expect, test } from '@playwright/test'
import { openProjectFile, savedProject, setup } from './canvas-helpers.js'

const active = (page) => page.locator('.layer-button')
const scope = (page) => page.getByLabel('모든 레이어에서 선택')
const offer = (page) => page.getByRole('button', { name: '전환 후 선택' })
const handles = (page) => page.locator('#overlay [data-handle=scale]')

async function coast(page) {
  await page.goto('/')
  await expect(active(page)).toHaveAccessibleName(/해변의 식물/)
  const b = await page.locator('#art').boundingBox()
  return [b.x + (360 * b.width) / 1200, b.y + (224 * b.height) / 900]
}

test('a missed click offers the sun’s layer without adding an undo step', async ({ page }) => {
  const sun = await coast(page)
  await expect(scope(page)).not.toBeChecked()
  await page.mouse.click(...sun)
  await expect(page.locator('.layer-offer')).toContainText('하늘과 먼 산')
  await expect(active(page)).toHaveAccessibleName(/해변의 식물/)
  await expect(handles(page)).toHaveCount(0)
  await page.keyboard.press('Tab')
  await expect(offer(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(active(page)).toHaveAccessibleName(/하늘과 먼 산/)
  await expect(handles(page)).toHaveCount(4)
  await expect(page.locator('[data-action=undo]')).toBeDisabled()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('[data-action=undo]')).toBeEnabled()
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-action=undo]')).toBeDisabled()
})

test.describe('mobile selection', () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 760 } })
  test('touch can accept the offer on a small screen', async ({ page }) => {
    const sun = await coast(page)
    await page.touchscreen.tap(...sun)
    await expect(offer(page)).toBeInViewport()
    await offer(page).tap()
    await expect(handles(page)).toHaveCount(4)
    await expect(offer(page)).toBeHidden()
  })
})

test('locked and hidden artwork cannot be picked, even with automatic switching', async ({ page }) => {
  const sun = await coast(page)
  await scope(page).check()
  await page.reload()
  await expect(scope(page)).toBeChecked()
  const sky = page.locator('.layerRow').filter({ hasText: '하늘과 먼 산' })
  await active(page).click()
  await sky.getByTitle('레이어 잠금').click()
  await page.mouse.click(...sun)
  await expect(page.locator('#toast.show')).toContainText('잠겨')
  await expect(offer(page)).toBeHidden()
  await sky.getByTitle('잠금 해제').click()
  await sky.getByTitle('숨기기').click()
  await page.mouse.click(...sun)
  await expect(active(page)).toHaveAccessibleName(/해변의 식물/)
  await expect(handles(page)).toHaveCount(0)
  await expect(offer(page)).toBeHidden()
  await sky.getByTitle('보이기').click()
  await page.mouse.click(...sun)
  await expect(sky).toHaveClass(/current/)
  await expect(handles(page)).toHaveCount(4)
})

test('marquee, Shift and guides stay local and automatic dragging isolates legacy groups', async ({
  page,
}) => {
  const { click, drag } = await setup(page)
  const { data } = await savedProject(page)
  const record = data.records[data.index]
  const base = record.frame.layers[0]
  const rect = (id, x) => [id, { id, d: `M${x} 300h150v150h-150Z`, fill: '#aa5500', groups: ['group'] }]
  record.items.push(rect('left', 200), rect('right', 800))
  record.frame.layers = [
    { ...base, id: 'bottom', name: '아래', items: ['left'] },
    { ...base, id: 'top', name: '위', items: ['right'], dividers: ['M100 350H500'] },
  ]
  await openProjectFile(page, data)
  await drag(250, 400, 450, 500)
  await expect(offer(page)).toBeHidden()
  await scope(page).check()
  await click(250, 350)
  await expect(page.locator('[data-divider][data-selected]')).toHaveCount(1)
  await click(850, 400)
  await page.keyboard.down('Shift')
  await click(250, 400)
  await page.keyboard.up('Shift')
  await expect(active(page)).toHaveAccessibleName(/위/)
  await expect(handles(page)).toHaveCount(4)
  await drag(250, 400, 350, 400)
  await expect(active(page)).toHaveAccessibleName(/아래/)
  const { layers } = await savedProject(page)
  expect(layers[0].items[0].m[4]).toBeCloseTo(100, 0)
  expect(layers[1].items[0].m).toBeUndefined()
})
