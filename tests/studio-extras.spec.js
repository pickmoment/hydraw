import { expect, test } from '@playwright/test'
import { save, savedProject, setup } from './canvas-helpers.js'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const tool = (page) => page.locator('#dock [data-action="tool:wash"]')

test('the photo stand and exhibition frames leave the artwork untouched', async ({ page }) => {
  await setup(page, '<rect x="420" y="230" width="360" height="440" fill="#514ecc"/>')
  const original = await save(page)
  await tool(page).click()
  await button(page, '수채화').click()
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    button(page, '참고 사진').click(),
  ])
  await chooser.setFiles('public/preview.png')
  await button(page, '참고 사진 확대').click()
  await expect(button(page, '참고 사진 맞춤')).toHaveText('140%')
  const handle = button(page, '참고 사진 이동')
  const origin = await handle.boundingBox()
  await handle.press('ArrowRight')
  expect((await handle.boundingBox()).x).toBeGreaterThan(origin.x)
  await button(page, '참고 사진 접기').click()
  await expect(page.locator('.studio-photo img')).toBeHidden()
  await button(page, '참고 사진 펼치기').click()
  await expect(page.locator('.studio-photo img')).toBeVisible()
  await button(page, '전시 보기').click()
  const canvas = page.getByLabel('전시 작품')
  await expect(canvas).toBeVisible()
  expect(
    await canvas.evaluate((c) =>
      Array.from(c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data),
    ),
  ).toEqual([81, 78, 204, 255])
  await button(page, '황동').click()
  await expect(page.locator('.studio-exhibit')).toHaveAttribute('data-frame', 'brass')
  await page.keyboard.press('Escape')
  await button(page, '참고 사진 닫기').click()
  expect(await save(page)).toEqual(original)
})

test.describe('mobile drawing practice', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test('practice uses the current brush outside the panel without adding history', async ({ page }) => {
    await setup(page)
    const original = await savedProject(page)
    await tool(page).tap()
    await button(page, '수채화').tap()
    await button(page, '연습지').tap()
    await expect(page.locator('#panel')).toBeHidden()
    const pad = page.getByLabel('붓 연습지')
    const hasPigment = () =>
      pad.evaluate((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(Boolean))
    await pad.tap()
    expect(await hasPigment()).toBe(true)
    await button(page, '연습지 비우기').tap()
    expect(await hasPigment()).toBe(false)
    await button(page, '연습지 닫기').tap()
    expect((await savedProject(page)).data.records).toEqual(original.data.records)
  })
})
