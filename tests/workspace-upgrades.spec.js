import { test, expect } from '@playwright/test'
import { setup } from './canvas-helpers.js'

const action = (page, name) => page.locator(`[data-action="${name}"]`).first().click()

test('mobile settings fold to a strip and a manual zoom stays centered on rotation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const panel = page.locator('#panel')
  const paper = page.locator('#paper')
  const active = page.locator('#dock .tool.active')
  const palette = await page.locator('#colors .swatch').first().boundingBox()
  expect(palette.width).toBeGreaterThanOrEqual(40)
  expect(palette.height).toBeGreaterThanOrEqual(40)

  await action(page, 'tool:pen')
  await expect(active.locator('.tool-settings-hint')).toBeVisible()
  await active.click()
  const beforeFold = await paper.boundingBox()
  const expanded = await panel.boundingBox()
  await panel.getByRole('button', { name: '도구 설정 접기' }).click()
  await expect(panel.getByRole('slider', { name: '굵기', exact: true })).toBeHidden()
  expect((await panel.boundingBox()).height).toBeLessThan(expanded.height)
  expect(await paper.boundingBox()).toEqual(beforeFold)
  await panel.getByRole('button', { name: '도구 설정 펼치기' }).click()
  await expect(panel.getByRole('slider', { name: '굵기', exact: true })).toBeVisible()
  await panel.getByRole('button', { name: '닫기' }).click()

  await action(page, 'plus')
  await action(page, 'plus')
  const zoomed = await paper.boundingBox()
  const percentage = await page.locator('#zoom .pct').textContent()
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(page.locator('#zoom .pct')).toHaveText(percentage)
  // Chromium rounds each layout position separately to 1/64 of a CSS pixel.
  await expect.poll(async () => (await paper.boundingBox()).x).toBeCloseTo(zoomed.x + (844 - 390) / 2, 1)
  expect((await paper.boundingBox()).height).toBeCloseTo(zoomed.height)
})

test('layer ordering, multi-select and bulk visibility remain undoable', async ({ page }) => {
  await setup(page)
  await action(page, 'panel:layers')
  const panel = page.locator('#panel')
  const rows = panel.locator('.layerRow')
  const names = rows.locator('.grow span')
  await panel.getByTitle('새 레이어').click()
  await panel.getByTitle('새 레이어').click()
  const lower = panel.getByRole('button', { name: '순서 변경 · 레이어 1' })
  const front = await rows.first().boundingBox()
  const handle = await lower.boundingBox()
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await page.mouse.down()
  await page.mouse.move(front.x + 12, front.y + 5, { steps: 5 })
  await page.mouse.up()
  await expect(names).toHaveText(['레이어 1', '레이어 3', '레이어 2'])

  await panel.getByRole('checkbox', { name: '레이어 1 선택' }).check()
  await panel.getByRole('checkbox', { name: '레이어 3 선택' }).check()
  await panel.getByRole('button', { name: '선택 레이어 숨기기' }).click()
  await expect(panel.getByRole('button', { name: '보이기', exact: true })).toHaveCount(2)
  await page.keyboard.press('Control+z')
  await expect(panel.getByRole('button', { name: '보이기', exact: true })).toHaveCount(0)
  await panel.getByRole('button', { name: '선택 레이어 복제' }).click()
  await expect(names).toHaveText([
    '레이어 1 복사본',
    '레이어 1',
    '레이어 3 복사본',
    '레이어 3',
    '레이어 2',
  ])
})

test('library search and sort surface an independent copy with a timestamp', async ({ page }) => {
  await setup(page)
  await action(page, 'drawingList')
  const modal = page.locator('#modal')
  const search = modal.getByRole('searchbox', { name: '그림 이름 검색' })
  const names = modal.locator('.drawing-info strong')
  await search.fill('없는')
  await expect(names).toHaveText(['제목 없는 그림'])
  await modal.getByRole('button', { name: '복제 · 제목 없는 그림' }).click()
  await expect(names).toHaveText(['제목 없는 그림 복사본', '제목 없는 그림'])
  await expect(modal.locator('time')).toHaveCount(2)
  await modal.getByRole('combobox', { name: '그림 정렬' }).selectOption('name')
  await expect(names).toHaveText(['제목 없는 그림', '제목 없는 그림 복사본'])
  await search.fill('일치하지 않는 이름')
  await expect(modal.getByRole('status')).toHaveText('검색 결과가 없어요.')
})

test('mobile save failure stays available and a retry clears the warning', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { drag } = await setup(page)
  await expect(page.locator('#status')).toHaveAttribute('title', '이 브라우저에 자동 저장됨')
  await page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (...args) {
      if (args[1] === 'readwrite' && window.failHydrawSave)
        throw new DOMException('Full', 'QuotaExceededError')
      return transaction.apply(this, args)
    }
    window.failHydrawSave = true
  })
  await page.keyboard.press('p')
  await drag(260, 360, 650, 450)
  const alert = page.locator('#save-alert')
  await expect(alert).toBeVisible()
  await expect(page.locator('#toast')).not.toHaveClass('show')
  await alert.getByRole('button').click()
  await expect(page.getByRole('heading', { name: '자동 저장 복구' })).toBeVisible()
  await page.evaluate(() => {
    window.failHydrawSave = false
  })
  await page.getByRole('button', { name: '다시 저장' }).click()
  await expect(page.locator('#modal .recovery-message')).toHaveText('그림을 이 브라우저에 저장했어요.')
  await expect(alert).toBeHidden()
})
