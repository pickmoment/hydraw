import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { geometry } from '../src/scene/geometry.js'
import { setup, savedProject, openProjectFile } from './canvas-helpers.js'

function controls(page) {
  const panel = page.locator('#panel')
  const choose = (n) =>
    panel
      .locator('.layerRow .grow')
      .getByText('레이어 ' + n, { exact: true })
      .click()
  const button = (title) => panel.getByTitle(title, { exact: true })
  const active = panel.locator('.current .grow')
  const key = (k) => page.keyboard.press(k)
  const layers = async () => (await savedProject(page)).layers
  const property = (name) => page.locator('#properties').getByRole('button', { name, exact: true })
  return { panel, button, choose, active, key, layers, property }
}

test('shadow and highlight independently use the base in picking, canvas, PNG, SVG and editable merge', async ({
  page,
}, info) => {
  const { click } = await setup(page, '', true)
  const { key, button, panel, active, layers } = controls(page)
  const { data } = await savedProject(page)
  const record = data.records[data.index]
  const template = record.frame.layers[0]
  const add = (name, id, d, fill) => {
    record.items.push([id, { id, d, fill }])
    return { ...template, id, name, items: [id] }
  }
  record.frame.layers = [
    add('밑색', 'base', 'M200 150H1000V750H200Z', '#00ff00'),
    add('그림자', 'shadow', 'M0 300H500V600H0Z', '#0000ff'),
    add('하이라이트', 'light', 'M700 300H1200V600H700Z', '#ff0000'),
  ]
  await openProjectFile(page, data)
  await expect(page.locator('.layer-button')).toHaveAccessibleName(/하이라이트/)
  const pixels = async (format) => {
    let src
    if (format) {
      await page.locator('[data-action="panel:export"]').click()
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('[data-action="' + format + '"]').click(),
      ])
      const bytes = await readFile(await file.path())
      src =
        'data:image/' + (format === 'svg' ? 'svg+xml' : 'png') + ';base64,' + bytes.toString('base64')
    }
    return page.locator('#art').evaluate(async (canvas, src) => {
      if (src) {
        const img = new Image()
        img.src = src
        await img.decode()
        canvas = document.createElement('canvas')
        canvas.width = img.width
        canvas.height = img.height
        canvas.getContext('2d').drawImage(img, 0, 0)
      }
      return [100, 300, 600, 800, 1100].map((x) =>
        Array.from(
          canvas.getContext('2d').getImageData((x * canvas.width) / 1200, canvas.height / 2, 1, 1).data,
        ).slice(0, 3),
      )
    }, src)
  }
  const white = [255, 255, 255],
    red = [255, 0, 0],
    green = [0, 255, 0],
    blue = [0, 0, 255]
  const target = [white, blue, green, red, white]
  await key('l')
  const mask = button('아래 레이어 영역에만 그리기')
  await expect(mask).toHaveAttribute('aria-pressed', 'false')
  await mask.click()
  await panel.locator('.grow').getByText('그림자').click()
  await mask.click()
  await panel.locator('.grow').getByText('하이라이트').click()
  await expect(panel.locator('.clip-indicator')).toHaveCount(2)
  await expect(panel.locator('.layer-mask small')).toContainText('밑색')
  await expect.poll(() => pixels()).toEqual(target)
  await page.screenshot({ path: info.outputPath('shared-mask.png') })
  const eye = (name) =>
    panel
      .locator('.layerRow')
      .filter({ hasText: name })
      .locator('button[title="숨기기"],button[title="보이기"]')
  await eye('그림자').click()
  await expect.poll(() => pixels()).toEqual([white, green, green, red, white])
  await eye('그림자').click()
  await eye('밑색').click()
  await expect.poll(() => pixels()).toEqual(Array(5).fill(white))
  await eye('밑색').click()
  await key('Escape')
  await click(1100, 450)
  await expect(page.locator('[data-handle=scale]')).toHaveCount(0)
  await click(800, 450)
  await expect(page.locator('[data-handle=scale]')).toHaveCount(4)
  for (const format of ['svg', 'png']) expect(await pixels(format)).toEqual(target)
  await key('l')
  await button('아래 레이어와 합치기').click()
  await expect(active).toHaveText('그림자')
  await expect(mask).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => pixels()).toEqual(target)
  await button('아래 레이어와 합치기').click()
  await expect(active).toHaveText('밑색')
  const merged = await savedProject(page)
  expect(merged.layers[0].items.map((i) => i.id)).toEqual(['base', 'shadow', 'light'])
  expect(merged.layers[0].items.every((item) => !item.cuts)).toBe(true)
  expect(merged.layers[0].items.slice(1).map((item) => geometry(item).bounds)).toEqual([
    { x: 200, y: 300, w: 300, h: 300 },
    { x: 700, y: 300, w: 300, h: 300 },
  ])
  await expect.poll(() => pixels()).toEqual(target)
  await key('Control+z')
  expect(await layers()).toHaveLength(2)
  await key('Control+y')
  await openProjectFile(page, merged.data)
  await expect.poll(() => pixels()).toEqual(target)
  expect(await pixels('svg')).toEqual(target)
  await click(800, 450)
  await expect(page.locator('[data-handle=scale]')).toHaveCount(4)
})

test('an open layer pane commits a pending curve to its source and remembers the active layer across reload and undo', async ({
  page,
}) => {
  const { click } = await setup(page, '', true)
  const { button, choose, active, key, layers, property } = controls(page)
  await key('b')
  await property('베지어').click()
  await key('l')
  await button('새 레이어').click()
  await choose(1)
  await click(200, 200)
  await click(500, 300)
  await choose(2)
  const [first, second] = await layers()
  expect(first.dividers).toHaveLength(1)
  expect(second.dividers).toBeUndefined()
  await choose(1)
  await button('새 레이어').click()
  await expect(active).toHaveText('레이어 3')
  await page.waitForSelector('#status[title*=저장됨]')
  await page.reload()
  await page.getByRole('button', { name: '레이어 3개 · 레이어 3' }).click()
  await expect(active).toHaveText('레이어 3')
  await key('Control+z')
  await expect(active).toHaveText('레이어 1')
  await key('Control+y')
  await expect(active).toHaveText('레이어 3')
})

test('checked operations protect locked layers, preserve order and delete only checked rows', async ({
  page,
}) => {
  await setup(page)
  const { panel, button, active, key } = controls(page)
  await key('l')
  const names = panel.locator('.layerRow .grow span')
  await button('새 레이어').click()
  await button('새 레이어').click()
  await panel.locator('.current').getByTitle('레이어 잠금').click()
  await expect(button('레이어 삭제')).toBeDisabled()
  await expect(button('레이어 비우기')).toBeDisabled()
  for (const n of [1, 2]) await panel.getByLabel('레이어 ' + n + ' 선택').check()
  await button('선택 레이어 잠금').click()
  await expect(button('선택 레이어 삭제')).toBeDisabled()
  await button('선택 레이어 잠금 해제').click()
  await button('선택 레이어 위로').click()
  await expect(names).toHaveText(['레이어 2', '레이어 1', '레이어 3'])
  await button('선택 레이어 삭제').click()
  await expect(names).toHaveText(['레이어 3'])
  await key('Control+z')
  await expect(names).toHaveCount(3)
  await expect(active).toHaveText('레이어 3')
})

test('clipping stays attached on insertion and is released when the base is lost', async ({ page }) => {
  const { drag } = await setup(page)
  const { key, button, choose, layers } = controls(page)
  await key('p')
  await drag(100, 450, 1100, 450)
  await key('l')
  await button('새 레이어').click()
  await drag(600, 100, 600, 800)
  await expect(button('레이어 비우기')).toBeEnabled()
  const opacity = page.getByRole('slider', { name: '레이어 불투명도' })
  await opacity.press('ArrowLeft')
  await expect(button('아래 레이어와 합치기')).toBeDisabled()
  await opacity.press('End')
  await expect(button('아래 레이어와 합치기')).toBeEnabled()
  await button('아래 레이어 영역에만 그리기').click()
  await expect(button('아래 레이어와 합치기')).toBeEnabled()
  await button('아래 레이어와 합치기').click()
  const merged = await savedProject(page)
  const cropped = merged.layers[0].items[1]
  expect(cropped.spine).toBeUndefined()
  expect(cropped.cuts).toBeUndefined()
  expect(geometry(cropped).bounds.h).toBeCloseTo(12, 0)
  await key('Control+z')
  expect((await layers())[1].items[0].spine).toBeTruthy()
  await choose(1)
  await button('새 레이어').click()
  expect((await layers())[1].clip).toBe(true)
  await key('Control+z')
  await button('레이어 삭제').click()
  expect((await layers())[0].clip).toBeFalsy()
  await expect
    .poll(() =>
      page
        .locator('#art')
        .evaluate((c) => c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[0]),
    )
    .toBeLessThan(100)
  await key('Control+z')
  await choose(2)
  await button('아래로').click()
  expect((await layers())[0].clip).toBeFalsy()
})

test('art and guides transfer in place, merge and clear without losing editability', async ({
  page,
}, info) => {
  const { drag } = await setup(page, '', true)
  const { key, button, property, layers } = controls(page)
  await key('p')
  await drag(150, 450, 800, 450)
  await key('v')
  await key('Control+a')
  const original = (await layers())[0].items[0]
  await key('Control+c')
  await property('다른 레이어로').scrollIntoViewIfNeeded()
  await page.locator('#properties').screenshot({ path: info.outputPath('commands.png') })
  await property('다른 레이어로').click()
  await page.screenshot({ path: info.outputPath('transfer.png') })
  await page.locator('[data-action="transfer:move"]').click()
  const moved = await layers()
  expect(moved[0].items).toHaveLength(0)
  expect(moved[1].items).toEqual([original])
  await key('Control+z')
  expect((await layers())[0].items).toEqual([original])
  await key('Control+y')
  await key('b')
  await property('직선').click()
  await drag(300, 100, 300, 700)
  await key('v')
  await property('밑그림 선 전체 선택').click()
  const guide = (await layers())[1].dividers[0]
  await key('Control+c')
  await property('다른 레이어로').click()
  await page.locator('[data-action="transfer:copy"]').click()
  await key('Control+Shift+v')
  const copied = await layers()
  expect(copied[0].dividers).toEqual([guide, guide])
  expect(copied[0].items).toEqual([])
  expect(copied[1].dividers).toEqual([guide])
  await key('l')
  await button('위로').click()
  await button('아래 레이어와 합치기').click()
  const merged = await savedProject(page)
  expect(merged.layers).toHaveLength(1)
  expect(merged.layers[0].items).toEqual([original])
  expect(merged.layers[0].dividers).toEqual([guide, guide, guide])
  await button('레이어 비우기').click()
  const [empty] = await layers()
  expect(empty.items).toEqual([])
  expect(empty.dividers).toBeUndefined()
  await key('Control+z')
  expect(await layers()).toEqual(merged.layers)
  await openProjectFile(page, merged.data)
  expect(await layers()).toEqual(merged.layers)
})

test('compact layer panel supports copying a shape in place while skipping locked destinations', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const { drag } = await setup(page)
  const { key, choose, panel, button, layers } = controls(page)
  await key('p')
  await drag(100, 100, 700, 500)
  await key('l')
  await button('새 레이어').click()
  await panel.locator('.current').getByTitle('레이어 잠금').click()
  await choose(1)
  await page.screenshot({ path: info.outputPath('mobile-layers.png') })
  await key('Escape')
  await key('v')
  await key('Control+a')
  await key('Control+c')
  await page.locator('#dock .tool.active').click()
  await panel.getByRole('button', { name: '다른 레이어로' }).click()
  await expect(page.locator('#transfer-layer option').first()).toBeDisabled()
  await page.locator('[data-action="transfer:copy"]').click()
  await key('Control+Shift+v')
  const [source, copies, locked] = await layers()
  expect(locked.items).toHaveLength(0)
  expect(copies.items).toHaveLength(2)
  for (const copy of copies.items) {
    expect(copy.id).not.toBe(source.items[0].id)
    expect({ ...copy, id: source.items[0].id }).toEqual(source.items[0])
  }
})
