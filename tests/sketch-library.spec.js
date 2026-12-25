import { test, expect } from '@playwright/test'
import { setup, savedProject, toolOptions } from './canvas-helpers.js'
import { editablePath } from '../src/geometry/curves.js'

const guides = (page) => page.locator('[data-divider]')
const selectedGuides = (page) => page.locator('[data-divider][data-selected]')

async function openGallery(page) {
  await page.keyboard.press('b')
  await toolOptions(page)
  await page.locator('#panel [data-action="gallery:insert"]').click()
  return page.locator('#modal')
}

test('sketch-library saves a selected element and reuses it across drawings offline on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await setup(page, '', true)
  const modal = await openGallery(page)
  await modal.locator('[data-action="insertSketch:part-star"]').click()
  await expect(selectedGuides(page)).toHaveCount(1)
  const [source] = (await savedProject(page)).layers[0].dividers
  await toolOptions(page)
  await page.locator('#panel').getByRole('button', { name: '내 요소에 저장' }).click()
  const name = '별 <창문> & 점선'
  await modal.getByLabel('요소 이름').fill(name)
  await modal.getByRole('button', { name: '저장', exact: true }).click()
  await expect(modal).toBeHidden()
  expect((await savedProject(page)).layers[0].dividers).toEqual([source])

  await page.evaluate(() => localStorage.setItem('hydraw-sketch-element-broken', '{'))
  await page.reload()
  await page.locator('#top [data-action="gallery"]').click()
  await modal.locator('[data-action="new:0"]').click()
  await openGallery(page)
  await modal.getByRole('button', { name: '내 요소', exact: true }).click()
  const card = modal.getByRole('button', { name: `${name} 추가` })
  await expect(card.locator('svg path')).toHaveCount(1)
  await expect(modal.getByLabel('완성 예시')).toBeHidden()
  expect(await modal.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await modal.getByLabel('추가 크기').selectOption('.5')
  await card.click()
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

  await openGallery(page)
  await modal.getByRole('button', { name: '내 요소', exact: true }).click()
  const remove = modal.getByRole('button', { name: `${name} 삭제` })
  const confirmation = modal.locator('.sketch-element-confirm')
  await remove.click()
  await confirmation.getByRole('button', { name: '취소' }).click()
  await expect(card).toBeVisible()
  await remove.click()
  await confirmation.getByRole('button', { name: '삭제', exact: true }).click()
  await expect(modal.getByRole('status')).toContainText('저장한 요소가 없어요.')
  await page.reload()
  await expect(guides(page)).toHaveCount(1)
  await openGallery(page)
  await modal.getByRole('button', { name: '내 요소', exact: true }).click()
  await expect(card).toHaveCount(0)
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
