import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { setup, save, toolOptions } from './canvas-helpers.js'

async function blankDrawing(page) {
  await page.locator('[data-action="gallery"]').click()
  await page.locator('[data-action="new:0"]').click()
}

const overlapping =
  '<rect x="100" y="200" width="550" height="400" fill="#ff0000"/>' +
  '<rect x="300" y="250" width="550" height="400" fill="#00ff00"/>' +
  '<rect x="500" y="300" width="550" height="400" fill="#0000ff"/>'

test('overlap order drives rendering, picking, history, offline reload and SVG export', async ({
  page,
}, info) => {
  const { click } = await setup(page, overlapping, true)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const order = async () => (await save(page)).map((i) => i.fill)
  const [red, green, blue] = await order()
  const pixel = (x) =>
    page.locator('#art').evaluate((canvas, x) => {
      const rgb = canvas
        .getContext('2d')
        .getImageData((x * canvas.width) / 1200, (420 * canvas.height) / 900, 1, 1).data
      return Array.from(rgb).slice(0, 3)
    }, x)
  await click(180, 420)
  await expect(button('맨 뒤로')).toBeDisabled()
  await expect(button('한 단계 뒤로')).toBeDisabled()
  await expect.poll(() => pixel(400)).toEqual([0, 255, 0])
  await button('한 단계 앞으로').click()
  expect(await order()).toEqual([green, red, blue])
  await expect.poll(() => pixel(400)).toEqual([255, 0, 0])
  await expect.poll(() => pixel(550)).toEqual([0, 0, 255])
  await page.screenshot({ path: info.outputPath('order.png') })
  await button('맨 앞으로').click()
  await expect(button('한 단계 앞으로')).toBeDisabled()
  await expect.poll(() => pixel(550)).toEqual([255, 0, 0])
  await click(80, 80)
  await click(550, 420)
  await button('한 단계 뒤로').click()
  expect(await order()).toEqual([green, red, blue])
  await button('맨 뒤로').click()
  expect(await order()).toEqual([red, green, blue])
  await page.keyboard.press('Control+Shift+]')
  expect(await order()).toEqual([green, blue, red])
  await page.keyboard.press('Control+z')
  expect(await order()).toEqual([red, green, blue])
  await page.keyboard.press('Control+y')
  await page.waitForSelector('#status[title*=저장됨]')
  await page.reload()
  await expect.poll(() => pixel(550)).toEqual([255, 0, 0])
  expect(await order()).toEqual([green, blue, red])
  await page.locator('[data-action="panel:export"]').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action="svg"]').click(),
  ])
  const svg = await readFile(await download.path(), 'utf8')
  const positions = [green, blue, red].map((c) => svg.indexOf('fill="' + c + '"'))
  expect(positions[0]).toBeGreaterThan(-1)
  expect(positions[1]).toBeGreaterThan(positions[0])
  expect(positions[2]).toBeGreaterThan(positions[1])
})

test('mobile selection settings reorder objects without losing node editing', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const { click } = await setup(page, overlapping)
  await click(180, 420)
  await toolOptions(page)
  const panel = page.locator('#panel')
  const button = (name) => panel.getByRole('button', { name, exact: true })
  await button('한 단계 앞으로').click()
  await expect(button('한 단계 뒤로')).toBeEnabled()
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: info.outputPath('order-mobile.png') })
  await button('노드 편집').click()
  await button('맨 앞으로').click()
  await expect(page.locator('[data-handle=node]')).toHaveCount(4)
  await expect(button('맨 앞으로')).toBeDisabled()
  await page.keyboard.press('Control+[')
  await expect(button('맨 앞으로')).toBeEnabled()
  await expect(page.locator('[data-handle=node]')).toHaveCount(4)
  expect((await save(page)).map((i) => i.fill)).toEqual(['#00ff00', '#ff0000', '#0000ff'])
})

test('align, distribute and paste an independent group into another drawing', async ({ page }) => {
  await setup(
    page,
    '<rect x="200" y="200" width="100" height="100"/>' +
      '<rect x="400" y="300" width="100" height="100"/>' +
      '<rect x="800" y="400" width="100" height="100"/>',
  )
  await page.keyboard.press('Control+a')
  await toolOptions(page)
  await page.locator('[data-action="align:top"]').click()
  await page.locator('[data-action="distribute:x"]').click()
  await page.keyboard.press('Control+g')
  const original = await save(page)
  expect(original[1].m.slice(4)).toEqual([100, -100])
  expect(original[2].m.slice(4)).toEqual([0, -200])
  await page.keyboard.press('Control+c')
  await blankDrawing(page)
  await page.keyboard.press('Control+v')
  const pasted = await save(page)
  expect(pasted).toHaveLength(3)
  expect(pasted.map((item) => item.m)).toEqual(original.map((item) => item.m))
  expect(pasted[0].id).not.toBe(original[0].id)
  expect(pasted[0].groups).toHaveLength(1)
  expect(pasted[1].groups).toEqual(pasted[0].groups)
  expect(pasted[0].groups).not.toEqual(original[0].groups)
  await page.keyboard.press('Control+z')
  expect(await save(page)).toHaveLength(0)
})

test('gradient controls, canvas, project reopen and SVG re-import retain both colors', async ({
  page,
}) => {
  const { click } = await setup(page, '<rect x="300" y="250" width="600" height="400" fill="#ff0000"/>')
  await click(600, 450)
  await toolOptions(page)
  const button = (name) => page.locator('#panel').getByRole('button', { name, exact: true })
  await button('그라데이션').click()
  await button('선형').click()
  await page.locator('#gradient-end').fill('#0000ff')
  const pixels = () =>
    page.locator('#art').evaluate((canvas) => {
      const ctx = canvas.getContext('2d')
      return [340, 600, 860].map((x) => {
        const [red, , blue] = ctx.getImageData((x * canvas.width) / 1200, canvas.height / 2, 1, 1).data
        return Math.sign(red - blue)
      })
    })
  await expect.poll(async () => (await pixels()).filter((_, i) => i !== 1)).toEqual([1, -1])
  await button('방사형').click()
  await expect.poll(pixels).toEqual([-1, 1, -1])
  const [project] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  await page.locator('#file').setInputFiles({
    name: 'gradient.hydraw',
    mimeType: 'application/json',
    buffer: await readFile(await project.path()),
  })
  await page.locator('#go').click()
  const [item] = await save(page)
  expect(item).toMatchObject({ fill: '#ff0000', gradient: { type: 'radial', end: '#0000ff' } })
  await page.locator('[data-action="panel:export"]').click()
  const [svg] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action="svg"]').click(),
  ])
  const buffer = await readFile(await svg.path())
  expect(buffer.toString()).toContain('<radialGradient')
  await blankDrawing(page)
  await page.locator('#file').setInputFiles({ name: 'gradient.svg', mimeType: 'image/svg+xml', buffer })
  await expect.poll(pixels).toEqual([-1, 1, -1])
  await page.locator('#side .layer-button').click()
  await expect(page.locator('.layerRow .grow').getByText('가져온 SVG', { exact: true })).toBeVisible()
  expect((await save(page)).at(-1)).toMatchObject({ fill: item.fill, gradient: item.gradient })
})
