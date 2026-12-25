import { test, expect } from '@playwright/test'

test('desktop pen details and presets are available below the same basic controls', async ({ page }) => {
  await page.goto('/')
  const pen = page.locator('#dock [data-action="tool:pen"]')
  await pen.click()
  const properties = page.locator('#properties')
  const size = properties.getByRole('slider', { name: '굵기', exact: true })
  const pressure = properties.getByRole('slider', { name: '필압 감도' })
  const details = properties.locator('.pen-properties summary')
  const presets = properties.locator('.brush-library summary')
  await expect(details).toHaveText('세부 설정')
  await expect(presets).toHaveText('내 펜 프리셋')
  await expect(page.locator('#panel')).toBeHidden()
  await expect(pressure).toBeHidden()
  await size.press('ArrowRight')
  const value = await size.inputValue()
  const before = await size.boundingBox()

  await details.press('Enter')
  await expect(pressure).toBeVisible()
  await pen.press('Enter')
  await expect(pen).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#panel').locator('.pen-properties')).toHaveJSProperty('open', true)
  await expect(page.getByRole('slider', { name: '굵기', exact: true })).toHaveCount(1)
  await expect(size).toHaveValue(value)
  expect(await size.boundingBox()).toEqual(before)
  await page.keyboard.press('Tab')
  await expect(page.locator('#panel').getByTitle('닫기')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(pen).toBeFocused()
  await expect(page.locator('#panel')).toBeHidden()
  expect(await size.boundingBox()).toEqual(before)

  await details.press('Enter')
  await presets.press('Enter')
  await properties.getByLabel('프리셋 이름').fill('나의 펜')
  await properties.getByRole('button', { name: '현재 펜 저장' }).click()
  await expect(properties.getByRole('button', { name: '프리셋 적용 · 나의 펜' })).toBeVisible()

  await details.press('Enter')
  await properties.evaluate((element) => {
    element.parentElement.scrollTop = 60
  })
  await expect.poll(() => properties.evaluate((element) => element.parentElement.scrollTop)).toBe(60)
  const scrolled = await size.boundingBox()
  await pen.click()
  expect(await size.boundingBox()).toEqual(scrolled)
})

test('open pen details retain their state when switching between desktop and mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const pen = page.locator('#dock [data-action="tool:pen"]')
  await pen.click()
  await pen.click()
  const panel = page.locator('#panel')
  const details = panel.locator('.pen-properties')
  const size = panel.getByRole('slider', { name: '굵기', exact: true })
  await details.locator('summary').click()
  await size.press('ArrowRight')
  const value = await size.inputValue()

  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(details).toHaveJSProperty('open', true)
    await expect(size).toHaveValue(value)
    await expect(page.getByRole('slider', { name: '굵기', exact: true })).toHaveCount(1)
  }
  await expect(panel.getByRole('button', { name: '도구 설정 접기' })).toBeVisible()
})
