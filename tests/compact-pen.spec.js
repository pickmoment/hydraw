import { expect, test } from '@playwright/test'
import { setup } from './canvas-helpers.js'

test('compact pen settings expose brush controls and keep pressure and presets folded', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await page.locator('#dock [data-action="tool:pen"]').click()
  await page.locator('#quick-tool').click()

  const panel = page.locator('#panel')
  const width = panel.getByRole('slider', { name: '굵기', exact: true })
  const opacity = panel.getByRole('slider', { name: '불투명도', exact: true })
  const types = panel.getByRole('group', { name: '펜 종류' })
  const pressure = panel.getByRole('slider', { name: '필압 감도' })
  const details = panel.locator('.pen-properties summary')
  const presets = panel.locator('.brush-library summary')
  const layer = page.locator('#side .layer-button')
  await page.setViewportSize({ width: 568, height: 320 })
  for (const control of [width, opacity, types]) {
    await expect(control).toBeInViewport({ ratio: 1 })
  }
  for (const [widthPx, height] of [
    [320, 640],
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width: widthPx, height })
    for (const control of [width, opacity, types, details, presets]) {
      await expect(control).toBeInViewport({ ratio: 1 })
    }
    await expect(layer.locator('small').first()).toHaveText('해변의 식물')
    await expect(layer.locator('small').first()).toBeInViewport({ ratio: 1 })
    await expect(pressure).toBeHidden()
  }

  await types.getByRole('button', { name: '붓펜' }).click()
  await expect(types.getByRole('button', { name: '붓펜' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#quick-tool')).toHaveAccessibleName(/붓펜/)
  await opacity.press('Home')
  await expect(panel.getByLabel('불투명도 값')).toHaveValue('1')
  await details.click()
  await expect(pressure).toBeVisible()
  await panel.getByRole('button', { name: '도구 설정 접기' }).click()
  await expect(width).toBeHidden()
  await panel.getByRole('button', { name: '도구 설정 펼치기' }).click()
  await expect(width).toBeVisible()
  await expect(pressure).toBeVisible()

  await layer.click()
  await panel.locator('.current').getByRole('button', { name: '레이어 잠금' }).click()
  await expect(layer).toHaveAccessibleName(/해변의 식물 · 잠김/)
  await expect(layer.locator('svg')).toBeVisible()
})

test('a save failure leaves zoom and the sketch visibility toggle available on narrow phones', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const { click } = await setup(page)
  await expect(page.locator('#status')).toHaveAttribute('title', /저장됨/)
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'local' && key?.[0] === 'frame') {
        IDBObjectStore.prototype.put = put
        this.transaction.abort()
        throw new DOMException('Storage limit', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
  })
  await page.keyboard.press('p')
  await click(250, 180)

  const alert = page.locator('#save-alert')
  const toggle = page.locator('#zoom [data-action="toggleSketch"]')
  const zoom = page.locator('#zoom')
  await expect(alert).toHaveText('자동 저장 실패')
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 640 })
    await expect(alert).toBeInViewport({ ratio: 1 })
    const warning = await alert.boundingBox()
    const controls = await zoom.boundingBox()
    expect(warning.y).toBeGreaterThan(controls.y + controls.height)
    const visible = (await toggle.getAttribute('aria-pressed')) === 'true'
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', String(!visible))
  }
  await alert.getByRole('button').click()
  await expect(page.locator('#retrySave')).toBeVisible()
})
