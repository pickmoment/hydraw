import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { setup, save, toolOptions } from './canvas-helpers.js'

async function blankDrawing(page) {
  await page.locator('[data-action="gallery"]').click()
  await page.locator('[data-action="new:0"]').click()
}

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
  const imported = page.locator('#quick-layers').getByText('가져온 SVG', { exact: true })
  await expect(imported).toHaveCount(0)
  await page.locator('#file').setInputFiles({ name: 'gradient.svg', mimeType: 'image/svg+xml', buffer })
  // The toast may still describe the first import. Wait for this document's layer.
  await expect(imported).toBeVisible()
  await expect.poll(pixels).toEqual([-1, 1, -1])
  expect((await save(page)).at(-1)).toMatchObject({ fill: item.fill, gradient: item.gradient })
})
