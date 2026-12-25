import { importParts } from './personal-parts.js'
import { test, expect } from '@playwright/test'
import { setup, savedProject, toolOptions } from './canvas-helpers.js'
import { editablePath } from '../src/geometry/curves.js'

const guides = (page) => page.locator('[data-divider]')
const selectedGuides = (page) => page.locator('[data-divider][data-selected]')

async function openGallery(page) {
  await page.keyboard.press('b')
  await toolOptions(page)
  await page.locator('#panel [data-action=parts]').click()
  return page.locator('#part-library')
}

test('save, export, reuse and restore a personal part in an offline mobile drawing', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 780 })
  const { click } = await setup(page, '', true)
  const lib = await openGallery(page)
  const modal = page.locator('#modal')
  await expect(lib.locator('[data-part-id]')).toHaveCount(0)
  await expect(lib.locator('.part-empty')).toContainText('저장한 부품이 없어요')
  await importParts(page)
  await lib.locator('[data-part-id=personal-ch-egg]').click()
  await click(600, 450)
  await expect(selectedGuides(page)).toHaveCount(1)
  const [source] = (await savedProject(page)).layers[0].dividers
  await lib.locator('[data-action=saveSketchElement]').click()
  const name = '내 얼굴 <창문> & 점선'
  await modal.getByLabel('부품 이름').fill(name)
  await modal.getByLabel('태그').fill('정면 서연')
  await modal.getByRole('button', { name: '저장', exact: true }).click()
  await expect(modal).toBeHidden()
  expect((await savedProject(page)).layers[0].dividers).toEqual([source])
  await page.evaluate(() => localStorage.setItem('hydraw-sketch-element-broken', '{'))
  await page.reload()
  await page.locator('#top [data-action=gallery]').click()
  await modal.locator('[data-action="new:0"]').click()
  await openGallery(page)
  await lib.locator('[data-tab=mine]').click()
  const card = lib.getByRole('button', { name: name + ' 배치' })
  await lib.getByLabel('부품 검색').fill('서연')
  await expect(card.locator('svg path')).toHaveCount(1)
  expect(await lib.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: info.outputPath('personal-mobile.png') })
  await lib.locator('[name=scale]').selectOption('0.5')
  await card.click()
  await click(600, 450)
  await expect(selectedGuides(page)).toHaveCount(1)
  const [layer] = (await savedProject(page)).layers
  expect(layer.items).toHaveLength(0)
  const sourceNodes = editablePath(source)[0].nodes
  const insertedNodes = editablePath(layer.dividers[0])[0].nodes
  expect(insertedNodes[1].x - insertedNodes[0].x).toBeCloseTo(
    (sourceNodes[1].x - sourceNodes[0].x) / 2,
    4,
  )
  await page.keyboard.press('Control+z')
  await expect(guides(page)).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  await expect(guides(page)).toHaveCount(1)
  if (await lib.locator('#part-browser').isHidden()) await lib.locator('.part-fold').click()
  const [file] = await Promise.all([page.waitForEvent('download'), lib.locator('.part-export').click()])
  const remove = lib.getByRole('button', { name: name + ' 삭제' })
  await remove.click()
  await modal.getByRole('button', { name: '취소' }).click()
  await expect(card).toBeVisible()
  await remove.click()
  await modal.getByRole('button', { name: '삭제', exact: true }).click()
  await expect(card).toHaveCount(0)
  await lib.locator('[type=file]').setInputFiles(await file.path())
  await expect(card).toBeVisible()
  await page.reload()
  await expect(guides(page)).toHaveCount(1)
  await openGallery(page)
  await lib.locator('[data-tab=mine]').click()
  await expect(card).toBeVisible()
})

test('sketch-library converts every selected pen centerline in place and undoes the copies together', async ({
  page,
}) => {
  const { click, drag } = await setup(page)
  await page.keyboard.press('p')
  await drag(250, 300, 520, 300)
  await drag(330, 560, 620, 430)
  await page.keyboard.press('v')
  await click(385, 300)
  await drag(385, 300, 480, 350)
  await page.keyboard.press('Control+a')
  const [before] = (await savedProject(page)).layers
  expect(before.items).toHaveLength(2)
  expect(before.items[0].m).toBeDefined()
  await page.keyboard.press('3')
  await page.locator('#properties').getByRole('button', { name: '중심선을 밑그림으로 복사' }).click()
  await expect(selectedGuides(page)).toHaveCount(2)
  const [after] = (await savedProject(page)).layers
  expect(after.items).toEqual(before.items)
  for (const [index, item] of before.items.entries()) {
    const [a, b, c, d, e, f] = item.m ?? [1, 0, 0, 1, 0, 0]
    const original = editablePath(item.spine)[0].nodes
    const copy = editablePath(after.dividers[index])[0].nodes
    expect(copy).toHaveLength(original.length)
    for (const [i, { x, y }] of original.entries()) {
      expect(copy[i].x).toBeCloseTo(a * x + c * y + e, 4)
      expect(copy[i].y).toBeCloseTo(b * x + d * y + f, 4)
    }
  }
  await page.keyboard.press('Control+z')
  await expect(guides(page)).toHaveCount(0)
  expect((await savedProject(page)).layers[0].items).toEqual(before.items)
  await page.keyboard.press('Control+Shift+z')
  await expect(guides(page)).toHaveCount(2)
})
