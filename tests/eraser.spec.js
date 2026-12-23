import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { setup, save } from './canvas-helpers.js'

const shapes =
  '<rect x="600" y="250" width="200" height="200" fill="#e52222"/>' +
  '<g transform="translate(200 250) scale(2)"><rect width="100" height="100" fill="#0022df"/></g>'

async function colors(page, xs, svg) {
  return page.locator('#art').evaluate(
    async (canvas, { xs, svg }) => {
      if (svg) {
        const img = new Image()
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
        await img.decode()
        canvas = document.createElement('canvas')
        canvas.width = img.width
        canvas.height = img.height
        canvas.getContext('2d').drawImage(img, 0, 0)
      }
      return xs.map((point) => {
        const [x, y] = Array.isArray(point) ? point : [point, 350]
        const [r, g, b] = canvas
          .getContext('2d')
          .getImageData((x * canvas.width) / 1200, (y * canvas.height) / 900, 1, 1).data
        return g > 220 ? 'white' : r > 180 ? (g > 100 ? 'pink' : 'red') : b > 150 ? 'blue' : 'ink'
      })
    },
    { xs, svg },
  )
}

test('a partial erase stays on a transformed object and exposes the item behind it for selection', async ({
  page,
}) => {
  const { click, drag } = await setup(page, shapes, true)
  await page.keyboard.press('e')
  await click(300, 350)
  const sample = () => colors(page, [300, 650, 700])
  await expect.poll(sample).toEqual(['white', 'red', 'red'])
  await page.keyboard.press('Control+z')
  await expect.poll(sample).toEqual(['blue', 'red', 'red'])
  await page.keyboard.press('Control+Shift+z')
  await page.keyboard.press('v')
  await drag(250, 350, 650, 350)
  await expect.poll(sample).toEqual(['white', 'blue', 'red'])
  await drag(700, 350, 300, 350)
  await expect.poll(sample).toEqual(['red', 'blue', 'white'])
  const items = await save(page)
  expect(items).toHaveLength(2)
  expect(items[0].cuts).toBeUndefined()
  expect(items[1].cuts).toHaveLength(1)
  await page.waitForSelector('#status[title*=저장됨]')
  await page.reload()
  await expect.poll(sample).toEqual(['red', 'blue', 'white'])
  await page.locator('[data-action="panel:export"]').click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action=svg]').click(),
  ])
  expect(await colors(page, [300, 650, 700], await readFile(await file.path(), 'utf8'))).toEqual([
    'red',
    'blue',
    'white',
  ])
})

test('overlapping cuts divide fill and affect every painted shape crossed on the layer', async ({
  page,
}) => {
  const { click, drag, color } = await setup(
    page,
    shapes + '<path d="M200 310H400" stroke="black" stroke-width="10" fill="none"/>',
  )
  await page.keyboard.press('e')
  await drag(300, 300, 300, 500)
  await drag(310, 340, 310, 210)
  await page.keyboard.press('f')
  await color(1)
  await click(245, 350)
  await expect.poll(() => colors(page, [245, 305, 360])).toEqual(['pink', 'white', 'blue'])
  const items = await save(page)
  expect(items).toHaveLength(3)
  expect(items[0].cuts).toBeUndefined()
  expect(items[1].cuts).toHaveLength(2)
  expect(items[2].cuts).toHaveLength(2)
})

test('a fully erased pen dot is removed, and fresh ink at the same spot is visible', async ({
  page,
}) => {
  const { click } = await setup(page)
  await page.keyboard.press('p')
  await click(300, 350)
  await page.keyboard.press('e')
  await click(300, 350)
  expect(await save(page)).toHaveLength(0)
  await page.keyboard.press('p')
  await click(300, 350)
  await expect.poll(() => colors(page, [300])).toEqual(['ink'])
})

test('opening a layer eraser preserves the undo frame and later ink stays independent', async ({
  page,
}) => {
  const { drag } = await setup(page, shapes)
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const project = JSON.parse(await readFile(await file.path(), 'utf8'))
  const frame = structuredClone(project.frames[project.index])
  project.items.push(
    ['mask', { id: 'mask', erase: true, fill: 'black', d: 'M280 325H320V375H280Z' }],
    ['new', { id: 'new', fill: 'black', d: 'M280 325H290V375H280Z' }],
  )
  frame.layers.at(-1).items.push('mask', 'new')
  project.frames.push(frame)
  project.index++
  await page.locator('#file').setInputFiles({
    name: 'legacy.hydraw',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  })
  await page.locator('#go').click()
  const sample = () => colors(page, [285, 300, 700])
  await expect.poll(sample).toEqual(['ink', 'white', 'red'])
  await page.keyboard.press('Control+z')
  await expect.poll(sample).toEqual(['blue', 'blue', 'red'])
  await page.keyboard.press('Control+Shift+z')
  await page.keyboard.press('v')
  await drag(250, 350, 650, 350)
  await expect.poll(sample).toEqual(['ink', 'white', 'red'])
  const items = await save(page)
  expect(items).toHaveLength(3)
  expect(items[1].m[4]).toBeCloseTo(600, 0)
  expect(items[2].cuts).toBeUndefined()
})

test('cuts travel with a pen stroke through grouping and duplication', async ({ page }) => {
  const { click, drag } = await setup(page)
  await page.keyboard.press('p')
  await drag(200, 350, 400, 350)
  await drag(200, 440, 400, 440)
  await page.keyboard.press('e')
  await click(300, 350)
  await page.keyboard.press('v')
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+g')
  await expect(page.locator('#overlay mask path')).toHaveCount(1)
  await page.keyboard.press('Control+d')
  await drag(278, 378, 650, 350)
  await expect
    .poll(() => colors(page, [250, 300, 650, 700, 750]))
    .toEqual(['ink', 'white', 'ink', 'white', 'ink'])
  const items = await save(page)
  expect(items).toHaveLength(4)
  expect(items[2].cuts).toEqual(items[0].cuts)
  expect(items[3].cuts).toBeUndefined()
})

test('an off-center hole rotates and scales with a blob, then accepts a new blob', async ({ page }) => {
  const { click, color } = await setup(page)
  await page.keyboard.press('b')
  await color(1)
  await click(400, 350)
  await page.keyboard.press('e')
  await click(435, 350)
  await page.keyboard.press('v')
  await click(370, 350)
  const handles = page.locator('#overlay circle')
  for (const [index, dx, dy] of [
    [2, 45, 45],
    [4, 130, 100],
  ]) {
    const { x, y, width, height } = await handles.nth(index).boundingBox()
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    await page.mouse.move(x + width / 2 + dx, y + height / 2 + dy, { steps: 4 })
    await page.mouse.up()
  }
  const [{ m }] = await save(page)
  expect(Math.abs(m[1])).toBeGreaterThan(1)
  const map = (x) => [x * m[0] + 350 * m[2] + m[4], x * m[1] + 350 * m[3] + m[5]]
  const sample = () => colors(page, [map(365), map(435)])
  await expect.poll(sample).toEqual(['pink', 'white'])
  await page.keyboard.press('b')
  await click(...map(435))
  await expect.poll(sample).toEqual(['pink', 'pink'])
})
