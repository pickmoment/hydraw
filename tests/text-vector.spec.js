import { test, expect } from '@playwright/test'
import { toolOptions, downloadText, savedProject, openProjectFile, setup } from './canvas-helpers.js'

const button = (page, name) => page.getByRole('button', { name, exact: true })

for (const offline of [false, true])
  test(
    (offline ? 'standalone' : 'web') + ' keeps editable outlines through conversion, export and undo',
    async ({ page }, info) => {
      const errors = []
      page.on('pageerror', (err) => errors.push(err.message))
      const scripts = []
      page.on('request', (req) => {
        if (req.resourceType() === 'script') scripts.push(req.url())
      })
      await setup(page, '', offline)
      await page.keyboard.press('t')
      await page.locator('#art').click({ position: { x: 150, y: 160 } })
      await page.locator('#text-editor').fill('안녕 B')
      await page.getByLabel('글자 크기').fill('112')
      await page.getByLabel('글자 굵기').selectOption('900')
      await expect(page.locator('#text-editor')).toHaveCSS('font-size', '112px')
      expect(scripts.some((url) => url.includes('layout-'))).toBe(false)
      await button(page, '입력 완료').click()
      await expect(page.locator('#text-editor')).toHaveCount(0)
      await page.locator('#dock .tool.active').click()
      await expect(page.locator('.text-sample')).toHaveText('안녕 B')
      expect(scripts.some((url) => url.includes('layout-'))).toBe(!offline)
      const original = (await savedProject(page)).layers[0].items[0]
      expect(original.text.ends).toHaveLength(3)
      expect(original.text.weight).toBe(900)
      expect(original.m.slice(0, 4)).toEqual([1, 0, 0, 1])
      await toolOptions(page)
      await button(page, '글자별로 분리').click()
      await page.getByLabel('원본을 숨긴 레이어에 보관').check()
      await page.screenshot({ path: info.outputPath('conversion.png') })
      await button(page, '벡터로 변환').click()
      const result = await savedProject(page)
      const converted = result.layers[0].items
      expect(converted).toHaveLength(3)
      expect(converted.every((i) => !i.text)).toBe(true)
      expect(converted.map((i) => i.d).join('')).toBe(original.d)
      expect(converted[2].d.match(/M/g)).toHaveLength(3)
      expect(result.layers.at(-1).visible).toBe(false)
      expect(result.layers.at(-1).items[0].text).toEqual(original.text)
      await toolOptions(page)
      await button(page, '노드 편집').click()
      expect(await page.locator('#overlay circle').count()).toBeGreaterThan(6)
      await page.locator('[data-action="panel:export"]').click()
      const svg = await downloadText(page, () => page.locator('[data-action=svg]').click())
      expect(svg).not.toContain('<text')
      expect(svg.match(/<path /g)).toHaveLength(3)
      await page.keyboard.press('Control+z')
      expect((await savedProject(page)).layers[0].items).toEqual([original])
      await page.keyboard.press('Control+Shift+z')
      expect((await savedProject(page)).layers[0].items).toEqual(converted)
      expect(errors).toEqual([])
    },
  )

test('a project missing its font still converts the saved paths as one object', async ({ page }) => {
  await setup(page)
  await page.keyboard.press('t')
  await page.locator('#art').click({ position: { x: 150, y: 160 } })
  await page.locator('#text-editor').fill('벡터 글자')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('#text-editor')).toHaveCount(0)
  await page.locator('#dock .tool.active').click()
  await expect(page.locator('.text-sample')).toBeVisible()
  const { data, layers } = await savedProject(page)
  const [original] = layers[0].items
  const { text, ...shape } = original
  original.text.fontId = 'local-unavailable'
  await openProjectFile(page, data)
  await page.keyboard.press('v')
  await page.locator('#art').click({ position: { x: 170, y: 185 } })
  await page.locator('#dock .tool.active').click()
  await button(page, '벡터로 변환').click()
  expect((await savedProject(page)).layers[0].items).toEqual([shape])
})
