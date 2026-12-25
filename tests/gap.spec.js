import { test, expect } from '@playwright/test'
import { setup, savedProject, openProjectFile, toolOptions } from './canvas-helpers.js'

const square = 'M200 200H1000V700H200Z'
const loose = 'M600 200V696'
const button = (host, name) => host.getByRole('button', { name, exact: true })
async function start(page, mobile) {
  const { click } = await setup(page, '', true)
  const { data } = await savedProject(page)
  const { frame } = data.records[data.index]
  const [layer] = frame.layers
  frame.layers = [
    { ...layer, id: 'outline', name: '고정', locked: true, dividers: [square] },
    { ...layer, id: 'lines', name: '선', dividers: [loose] },
  ]
  await openProjectFile(page, data)
  await page.keyboard.press('f')
  if (mobile) await toolOptions(page)
  const settings = page.locator(mobile ? '#panel' : '#properties')
  await button(settings, '밑그림').click()
  await button(settings, '영역 확인').click()
  return { click, settings, bar: page.locator('.gap-check') }
}

test('preview uses scoped boundaries and a single undo only removes the selected connection', async ({
  page,
}) => {
  const { click, settings, bar } = await start(page, false)
  await click(400, 400)
  await expect(bar).toContainText('400,000픽셀')
  await expect(page.locator('[data-gap-marker]')).toHaveCount(1)
  await button(bar, '연결 미리보기').click()
  await expect(bar).toContainText('200,000픽셀')
  const preview = await page.locator('[data-area-preview]').getAttribute('d')
  await button(bar, '원래 영역').click()
  await expect(bar).toContainText('400,000픽셀')
  await button(bar, '연결 미리보기').click()
  await button(bar, '연결 적용').click()
  await expect(bar).toBeHidden()
  const { layers } = await savedProject(page)
  expect(layers[0].dividers).toEqual([square])
  expect(layers[1].dividers).toHaveLength(2)
  expect(layers[1].items).toEqual([])
  await click(400, 400)
  expect((await savedProject(page)).layers[1].items[0].d).toEqual(preview)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  expect((await savedProject(page)).layers[1].dividers).toEqual([loose])
  await settings.getByLabel('참조 범위').selectOption('current')
  await button(settings, '영역 확인').click()
  await click(400, 400)
  await expect(bar).toContainText('열린 영역')
  await expect(page.locator('[data-gap-marker]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(bar).toBeHidden()
})

test.describe('phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })
  test('tap the gap to compare it on the canvas without committing', async ({ page }) => {
    const { bar } = await start(page, true)
    await expect(page.locator('#panel')).toBeHidden()
    const box = await page.locator('#art').boundingBox()
    const tap = (x, y) =>
      page.touchscreen.tap(box.x + (x * box.width) / 1200, box.y + (y * box.height) / 900)
    await tap(400, 400)
    await expect(bar).toContainText('400,000픽셀')
    await tap(600, 698)
    await expect(button(bar, '연결 적용')).toBeInViewport({ ratio: 1 })
    await button(bar, '영역 확인 닫기').tap()
    await expect(page.locator('[data-area-preview]')).toHaveCount(0)
    const { layers } = await savedProject(page)
    expect(layers[1].items).toEqual([])
    expect(layers[1].dividers).toEqual([loose])
  })
})
