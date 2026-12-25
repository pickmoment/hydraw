import { test, expect } from '@playwright/test'
import { setup, savedProject, openProjectFile, save } from './canvas-helpers.js'
import { parts, importParts, findPart } from './personal-parts.js'

const library = (page) => page.locator('#part-library')
const card = (page, id) => library(page).locator('[data-part-id="personal-' + id + '"]')
const selected = (page) => page.locator('[data-divider][data-selected]')
const lines = (page) => page.locator('[data-divider]')
const open = async (page) => {
  await page.keyboard.press('b')
  await page.locator('#properties [data-action=parts]').click()
  await expect(library(page)).toBeVisible()
  if (!(await library(page).locator('[data-part-id]').count())) await importParts(page)
}
const bounds = (loc) =>
  loc.evaluateAll((paths) => {
    const boxes = paths.map((path) => path.getBBox())
    return [
      Math.min(...boxes.map((b) => b.x)),
      Math.max(...boxes.map((b) => b.x + b.width)),
      Math.min(...boxes.map((b) => b.y)),
      Math.max(...boxes.map((b) => b.y + b.height)),
    ]
  })

test('filter, favorite, place a face, snap eyes and replace them without losing the host or history', async ({
  page,
}, info) => {
  const { click } = await setup(page)
  await open(page)
  const lib = library(page)
  await expect(lib.locator('[data-part-id]')).toHaveCount(parts.length)
  await lib.getByLabel('부품 검색').fill('달걀형')
  await lib.getByRole('button', { name: '달걀형 얼굴 즐겨찾기' }).click()
  await lib.getByLabel('부품 검색').fill('')
  await lib.locator('[data-tab=favorites]').click()
  await expect(lib.locator('[data-part-id]')).toHaveCount(1)
  await card(page, 'ch-egg').click()
  await click(600, 450)
  await expect(lines(page)).toHaveCount(1)
  await lib.locator('[data-tab=mine]').click()
  await lib.getByLabel('카테고리').selectOption('인물')
  await expect(lib.locator('[data-part-id]')).toHaveCount(4)
  await card(page, 'ch-dots').click()
  const box = await page.locator('#art').boundingBox()
  await page.mouse.move(box.x + box.width * 0.495, box.y + box.height * 0.51)
  await expect(page.locator('[data-part-preview]')).toHaveAttribute('stroke', '#009575')
  await click(592, 458)
  await expect(selected(page)).toHaveCount(2)
  const before = await bounds(selected(page))
  expect(Math.abs((before[0] + before[1]) / 2 - 600)).toBeLessThan(2)
  await card(page, 'ch-gentle').click()
  await lib.getByRole('button', { name: '선택 교체' }).click()
  await expect(selected(page)).toHaveCount(4)
  const after = await bounds(selected(page))
  expect(after[0]).toBeCloseTo(before[0], 2)
  expect(after[1]).toBeCloseTo(before[1], 2)
  expect(after[2] + after[3]).toBeCloseTo(before[2] + before[3], 2)
  await page.screenshot({ path: info.outputPath('face.png') })
  await lib.locator('[data-tab=recent]').click()
  await expect(lib.locator('[data-part-id]')).toHaveCount(3)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+z')
  await expect(lines(page)).toHaveCount(3)
  await page.keyboard.press('Control+y')
  await expect(lines(page)).toHaveCount(5)
  const { layers, data } = await savedProject(page)
  expect(layers[0].parts.map((p) => p.source)).toEqual(['ch-egg', 'ch-gentle'])
  await openProjectFile(page, data)
  expect((await savedProject(page)).layers).toEqual(layers)
  const pt = await lines(page)
    .nth(1)
    .evaluate((el) => {
      const { x, y } = el.getPointAtLength(8)
      return { x, y }
    })
  await click(pt.x, pt.y)
  await expect(selected(page)).toHaveCount(4)
  await page.keyboard.press('Control+d')
  const copy = (await savedProject(page)).layers[0]
  expect(copy.parts[2]).toEqual({ source: 'ch-gentle', indices: [5, 6, 7, 8] })
  await page.keyboard.press('Delete')
  expect((await savedProject(page)).layers).toEqual(layers)
  await page.reload()
  await open(page)
  await library(page).locator('[data-tab=favorites]').click()
  await expect(card(page, 'ch-egg')).toBeVisible()
})

test('mirrored pairs repeat on the canvas and Escape disarms before closing', async ({ page }) => {
  const { click } = await setup(page)
  await open(page)
  const lib = library(page)
  await lib.locator('[name=pair]').check()
  await lib.locator('[name=repeat]').check()
  await card(page, 'w-petal').click()
  await click(370, 200)
  await click(650, 600)
  await expect(lines(page)).toHaveCount(4)
  await expect(selected(page)).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(lib).toBeVisible()
  await click(260, 400)
  await expect(lines(page)).toHaveCount(4)
  await page.keyboard.press('Escape')
  await expect(lib).toBeHidden()
  await page.keyboard.press('Control+z')
  await expect(lines(page)).toHaveCount(2)
  expect(await save(page)).toEqual([])
})

test('a dragged part provides a closed coloring boundary without pre-painted fills', async ({
  page,
}) => {
  const { click } = await setup(page)
  await open(page)
  await card(page, 'ch-egg').dragTo(page.locator('#art'))
  await expect(lines(page)).toHaveCount(1)
  expect(await save(page)).toEqual([])
  await page.keyboard.press('f')
  await expect(library(page)).toBeHidden()
  await click(600, 450)
  expect(await save(page)).toHaveLength(1)
})

test('assembled parts keep their components after placing, grouping and undo', async ({ page }) => {
  const { click } = await setup(page)
  await open(page)
  const preset = findPart('composite')
  await card(page, preset.key).click()
  await click(600, 450)
  await page.keyboard.press('Escape')
  await expect(selected(page)).toHaveCount(preset.dividers.length)
  const initial = (await savedProject(page)).layers[0]
  expect(initial.parts).toEqual(preset.groups)
  await page.keyboard.press('Control+g')
  expect((await savedProject(page)).layers[0].parts).toHaveLength(1)
  await page.keyboard.press('Control+z')
  expect((await savedProject(page)).layers[0]).toEqual(initial)
})

test('start with parts at a custom size, place by keyboard and trim overlapping lines with undo', async ({
  page,
}) => {
  await page.goto('/')
  await page.locator('.new-art').click()
  await page.locator('#canvasWidth').fill('800')
  await page.locator('#canvasHeight').fill('800')
  await page.locator('[data-action="new:0"]').click()
  await open(page)
  await card(page, 'ch-dots').click()
  await page.keyboard.press('Enter')
  await card(page, 'ch-egg').click()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(lines(page)).toHaveCount(3)
  const old = await savedProject(page)
  const box = await bounds(selected(page))
  expect((box[0] + box[1]) / 2).toBeCloseTo(400, 1)
  const disclosure = page.locator('#properties summary').filter({ hasText: '겹친 선 정리' })
  await disclosure.click()
  await page.locator('#properties [data-action="partEdit:trim"]').click()
  await expect(lines(page)).toHaveCount(1)
  expect((await savedProject(page)).layers[0].parts).toEqual([{ source: 'ch-egg', indices: [0] }])
  await page.keyboard.press('Control+z')
  expect((await savedProject(page)).layers).toEqual(old.layers)
})
