import { test, expect } from '@playwright/test'
import { setup, save, savedProject, openProjectFile } from './canvas-helpers.js'

const rectangle = '<rect x="200" y="200" width="800" height="500" fill="#f3d2b1"/>'
const button = (page, name) =>
  page.locator('#properties').getByRole('button', { name, exact: true }).click()

test('background fill reaches the real canvas edges and leaves closed sketch cells intact', async ({
  page,
}) => {
  const { click, color } = await setup(page, '', true)
  const { data } = await savedProject(page)
  const dividers = ['M400 300H800V600H400Z']
  data.records[data.index].frame.layers[0].dividers = dividers
  await openProjectFile(page, data)
  await page.keyboard.press('f')
  await color(1)
  await click(600, 450)
  await color(3)
  await click(90, 90)
  const [inside, outside] = await save(page)
  expect(inside.fill).toBe('#ff929d')
  expect(outside.fill).toBe('#73c7f4')
  const colors = () =>
    page.locator('#art').evaluate((canvas) => {
      const ctx = canvas.getContext('2d')
      const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data)
      return [
        pixel(1, 1),
        pixel(canvas.width - 2, canvas.height - 2),
        pixel(canvas.width / 2, canvas.height / 2),
      ]
    })
  await expect.poll(colors).toEqual([
    [115, 199, 244, 255],
    [115, 199, 244, 255],
    [255, 146, 157, 255],
  ])
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([inside])
})

test('symmetry keeps the first gradient axis when both points share a face', async ({ page }) => {
  const { drag } = await setup(page, rectangle)
  await page.keyboard.press('f')
  await button(page, '선형')
  await page.locator('[data-action="panel:sym"]').click()
  await page.locator('#panel').getByText('켬', { exact: true }).click()
  await page.locator('[data-action="panel:sym"]').click()
  await drag(300, 450, 500, 450)
  const [item] = await save(page)
  expect(item.gradient.x2).toBeGreaterThan(item.gradient.x1)
  expect(item.patches).toBeUndefined()
  expect(item.underpaint).toBeUndefined()
})

test('custom reference preserves its original while reusing the new fill after reopening', async ({
  page,
}) => {
  const { click, color } = await setup(page, rectangle, true)
  const [original] = await save(page)
  async function custom() {
    await page.keyboard.press('f')
    await page.getByLabel('참조 범위').selectOption('custom')
    await page.getByRole('checkbox', { name: '가져온 SVG' }).check()
  }
  await custom()
  await color(1)
  await click(400, 400)
  const { data, layers } = await savedProject(page)
  const [, first] = layers.flatMap((l) => l.items)
  expect(first.bucket).toBe(true)
  await openProjectFile(page, data)
  await custom()
  await color(3)
  await click(450, 450)
  const items = await save(page)
  expect(items).toHaveLength(2)
  expect(items[0]).toEqual(original)
  expect(items[1]).toMatchObject({ id: first.id, d: first.d, fill: '#73c7f4' })
})

test('replace applies a medium to a whole stroke and just one disconnected contour', async ({
  page,
}) => {
  const { click } = await setup(
    page,
    '<path stroke="#151515" fill="none" stroke-width="40" d="M180 200H1000"/>' +
      '<path fill="#112233" d="M200 300H500V700H200ZM700 300H1000V700H700Z"/>',
  )
  await page.keyboard.press('f')
  await button(page, '크레용')
  await click(400, 200)
  await click(400, 500)
  const items = await save(page)
  const line = items.find((i) => i.width === 40)
  expect(line.patches).toMatchObject([{ stroke: true, medium: 'crayon' }])
  const shape = items.find((i) => i !== line)
  expect(shape.patches).toMatchObject([{ medium: 'crayon' }])
  expect(shape.medium).toBeUndefined()
  expect(shape.fill).toBe('#112233')
})
