import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { toolOptions } from './canvas-helpers.js'

const button = (page, name) => page.getByRole('button', { name, exact: true })
async function exportFile(page, trigger) {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger()])
  return readFile(await download.path(), 'utf8')
}
async function saved(page) {
  const data = JSON.parse(await exportFile(page, () => page.keyboard.press('Control+s')))
  const items = new Map(data.items)
  const layers = data.frames[data.index].layers.map((l) => ({
    ...l,
    items: l.items.map((ref) => items.get(ref)),
  }))
  return { data, layers, ink: layers.find((l) => l.role === 'ink').items }
}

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
      if (offline) await page.context().setOffline(true)
      await page.goto(offline ? pathToFileURL('dist/Hydraw.html').href : '/')
      await page.locator('[data-action=gallery]').click()
      await page.locator('[data-action="new:0"]').click()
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
      const original = (await saved(page)).ink[0]
      expect(original.text.ends).toHaveLength(3)
      expect(original.text.weight).toBe(900)
      expect(original.m.slice(0, 4)).toEqual([1, 0, 0, 1])
      await toolOptions(page)
      await button(page, '글자별로 분리').click()
      await page.getByLabel('원본을 숨긴 레이어에 보관').check()
      await page.screenshot({ path: info.outputPath('conversion.png') })
      await button(page, '벡터로 변환').click()
      const result = await saved(page)
      expect(result.ink).toHaveLength(3)
      expect(result.ink.every((i) => !i.text)).toBe(true)
      expect(result.ink.map((i) => i.d).join('')).toBe(original.d)
      expect(result.ink[2].d.match(/M/g)).toHaveLength(3)
      expect(result.layers.at(-1).visible).toBe(false)
      expect(result.layers.at(-1).items[0].text).toEqual(original.text)
      await toolOptions(page)
      await button(page, '노드 편집').click()
      expect(await page.locator('#overlay circle').count()).toBeGreaterThan(6)
      await page.locator('[data-action="panel:export"]').click()
      const svg = await exportFile(page, () => page.locator('[data-action=svg]').click())
      expect(svg).not.toContain('<text')
      expect(svg.match(/<path /g)).toHaveLength(3)
      await page.keyboard.press('Control+z')
      expect((await saved(page)).ink).toEqual([original])
      await page.keyboard.press('Control+Shift+z')
      expect((await saved(page)).ink).toEqual(result.ink)
      expect(errors).toEqual([])
    },
  )

test('a project missing its font still converts the saved paths as one object', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-action=gallery]').click()
  await page.locator('[data-action="new:0"]').click()
  await page.keyboard.press('t')
  await page.locator('#art').click({ position: { x: 150, y: 160 } })
  await page.locator('#text-editor').fill('벡터 글자')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('#text-editor')).toHaveCount(0)
  await page.locator('#dock .tool.active').click()
  await expect(page.locator('.text-sample')).toBeVisible()
  const {
    data,
    ink: [original],
  } = await saved(page)
  for (const [, item] of data.items) if (item.text) item.text.fontId = 'local-unavailable'
  await page.locator('#file').setInputFiles({
    name: 'test.hydraw',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await page.locator('#go').click()
  await page.keyboard.press('v')
  await page.locator('#art').click({ position: { x: 170, y: 185 } })
  await page.locator('#dock .tool.active').click()
  await button(page, '벡터로 변환').click()
  const { text, ...shape } = original
  expect((await saved(page)).ink).toEqual([shape])
})
