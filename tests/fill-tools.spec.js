import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { setup, save } from './canvas-helpers.js'

const rect = '<rect x="200" y="200" width="800" height="500" fill="#f3d2b1"/>'
const button = (page, name) =>
  page.locator('#properties').getByRole('button', { name, exact: true }).click()
test('a hidden divider, independent gradient, texture, handles and erasure survive save and undo', async ({
  page,
}, info) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const { click, drag, color } = await setup(page, rect)
  await page.keyboard.press('f')
  await button(page, '면 나누기')
  await button(page, '직선')
  await drag(600, 140, 600, 760)
  const lines = page.locator('[data-divider]')
  await expect(lines).toHaveCount(1)
  await button(page, '채우기')
  await page.getByLabel('채색 경계선 표시').uncheck()
  await expect(lines).toHaveCount(0)
  await color(1)
  await button(page, '선형')
  await page.getByLabel('끝 불투명도 값').fill('0')
  await page.getByLabel('끝 불투명도 값').press('Enter')
  await page.getByLabel('질감', { exact: true }).selectOption('dots')
  await drag(260, 450, 550, 450)
  await expect(page.locator('[data-fill-handle]')).toHaveCount(2)
  const [first] = await save(page)
  expect(first.fill).toBe('#f3d2b1')
  expect(first.patches).toHaveLength(1)
  expect(first.patches[0]).toMatchObject({
    fill: '#ff929d',
    pattern: 'dots',
    strength: 0.5,
    gradient: { type: 'linear', endAlpha: 0 },
  })
  await drag(550, 450, 510, 420)
  await page.screenshot({ path: info.outputPath('gradient.png') })
  await button(page, '단색')
  await page.getByLabel('질감', { exact: true }).selectOption('hatch')
  await color(2)
  await click(800, 450)
  const [second] = await save(page)
  expect(second.patches).toHaveLength(2)
  expect(second.patches[0].gradient.x2).not.toEqual(first.patches[0].gradient.x2)
  expect(second.patches[1].pattern).toBe('hatch')
  await button(page, '방사형')
  await click(400, 430)
  await expect(page.locator('[data-fill-handle]')).toHaveCount(2)
  await button(page, '경계선 지우기')
  await click(600, 450)
  await expect(lines).toHaveCount(0)
  expect(await save(page)).toEqual([second])
  await page.keyboard.press('Control+z')
  await expect(lines).toHaveCount(1)
  await page.keyboard.press('v')
  await expect(lines).toHaveCount(0)
  await page.waitForSelector('#status[title*=저장됨]')
  await page.reload()
  await page.locator('#art').waitFor()
  await page.keyboard.press('f')
  await expect(lines).toHaveCount(1)
  expect(await save(page)).toEqual([second])
  await page.locator('[data-action="panel:export"]').click()
  const [svg] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action="svg"]').click(),
  ])
  const xml = await readFile(await svg.path(), 'utf8')
  expect(xml).toContain('stop-opacity="0"')
  expect(xml).toContain('<pattern')
  expect(xml).not.toContain('#089bd9')
  const samples = await page.evaluate(async (xml) => {
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(xml)
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [225, 560, 800].map((x) => {
      const pixels = ctx.getImageData(x, 400, 24, 24).data
      const greens = []
      for (let j = 1; j < pixels.length; j += 4) greens.push(pixels[j])
      return [Math.min(...greens), Math.max(...greens)]
    })
  }, xml)
  expect(samples[0][1] - samples[0][0]).toBeGreaterThan(20)
  expect(samples[1]).toEqual([210, 210])
  expect(samples[2][1] - samples[2][0]).toBeGreaterThan(20)
  expect(errors).toEqual([])
})

test('offline guide nodes move independently and solid texture strength survives reload', async ({
  page,
}) => {
  const { click, drag } = await setup(page, rect, true)
  await page.keyboard.press('f')
  await button(page, '면 나누기')
  await button(page, '직선')
  await drag(500, 150, 500, 750)
  await click(500, 450)
  const handles = page.locator('[data-fill-handle="node"]')
  await expect(handles).toHaveCount(2)
  await drag(500, 150, 750, 150)
  expect(Number(await handles.first().getAttribute('cx'))).toBeGreaterThan(745)
  await button(page, '채우기')
  await page.getByLabel('질감', { exact: true }).selectOption('paper')
  await page.getByLabel('질감 강도 값').fill('75')
  await page.getByLabel('질감 강도 값').press('Enter')
  await expect(page.locator('.fill-sample g')).toHaveAttribute('opacity', '0.75')
  await click(400, 400)
  await page.waitForSelector('#status[title*=저장됨]')
  await page.reload()
  await page.locator('#art').waitFor()
  const [saved] = await save(page)
  expect(saved.patches).toHaveLength(1)
  expect(saved.patches[0]).toMatchObject({ pattern: 'paper', strength: 0.75 })
  await page.keyboard.press('f')
  await button(page, '경계선 지우기')
  await drag(400, 450, 900, 450)
  await expect(page.locator('[data-divider]')).toHaveCount(0)
  expect(await save(page)).toEqual([saved])
})

test('freehand and bezier guides bound a radial paper fill without visible ink', async ({ page }) => {
  const { click, drag } = await setup(page)
  await page.keyboard.press('f')
  await button(page, '면 나누기')
  await drag(250, 250, 950, 250)
  await button(page, '베지어')
  await click(900, 210)
  await click(900, 650)
  await click(300, 650)
  await click(300, 210)
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-divider]')).toHaveCount(2)
  await button(page, '채우기')
  await button(page, '방사형')
  await page.getByLabel('질감', { exact: true }).selectOption('paper')
  await drag(520, 440, 720, 440)
  const items = await save(page)
  expect(items).toHaveLength(1)
  expect(items[0]).toMatchObject({ pattern: 'paper', gradient: { type: 'radial' } })
})

test('mobile panels expose all fill modes and allow editing gradient stops', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const { drag } = await setup(page, rect)
  await page.keyboard.press('f')
  await page.locator('#dock .active').click()
  const panel = page.locator('#panel')
  await expect(panel.getByText('면 나누기', { exact: true })).toBeVisible()
  await expect(panel.getByText('경계선 지우기', { exact: true })).toBeVisible()
  await panel.getByRole('button', { name: '방사형', exact: true }).click()
  await panel.getByLabel('시작 색', { exact: true }).fill('#d04191')
  await panel.getByLabel('끝 색', { exact: true }).fill('#6222ba')
  await panel.getByLabel('질감', { exact: true }).selectOption('hatch')
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
  await page.screenshot({ path: info.outputPath('mobile-fill.png') })
  await panel.getByTitle('닫기').click()
  await drag(560, 430, 810, 430)
  await page.locator('#dock .active').click()
  await panel.getByRole('button', { name: '그라데이션 편집 완료' }).click()
  await expect(page.locator('[data-fill-handle]')).toHaveCount(0)
  await panel.getByTitle('닫기').click()
  const [item] = await save(page)
  expect(item).toMatchObject({
    fill: '#d04191',
    pattern: 'hatch',
    gradient: { type: 'radial', end: '#6222ba' },
  })
})
