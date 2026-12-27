import { expect, test } from '@playwright/test'
import { setup, save, savedProject, openProjectFile } from './canvas-helpers.js'

const red = (page, x, y) =>
  page
    .locator('#art')
    .evaluate(
      (c, [x, y]) =>
        c.getContext('2d').getImageData((x * c.width) / 1200, (y * c.height) / 900, 1, 1).data[0],
      [x, y],
    )

test('holding D starts under the mouse immediately and commits one pen stroke on release', async ({
  page,
}) => {
  const { xy } = await setup(page)
  await page.keyboard.press('p')
  await page.mouse.move(...xy(250, 300))
  await page.keyboard.down('d')
  await expect.poll(() => red(page, 250, 300)).toBeLessThan(100)
  await expect(page.locator('#pen-cursor')).toHaveClass(/drawing/)
  await page.mouse.move(...xy(500, 300), { steps: 4 })
  await page.keyboard.down('d')
  await page.mouse.move(...xy(800, 300))
  await page.keyboard.up('d')
  await expect(page.locator('#pen-cursor')).not.toHaveClass(/drawing/)
  await page.mouse.move(...xy(900, 600))
  const items = await save(page)
  expect(items).toHaveLength(1)
  expect(items[0].points[0].x).toBeCloseTo(250, 0)
  expect(items[0].points.at(-1).x).toBeCloseTo(800, 0)
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([])
  await page.keyboard.press('d')
  const [dot] = await save(page)
  expect(dot.points).toHaveLength(1)
  expect(dot.points[0].x).toBeCloseTo(900, 0)
})

test('a keyboard studio stroke respects the selected area and cancellation offline', async ({
  page,
}) => {
  const { xy } = await setup(page, '', true)
  const { data } = await savedProject(page)
  data.records[data.index].frame.layers[0].dividers = ['M600 0V900']
  await openProjectFile(page, data)
  await page.keyboard.press('w')
  await page.getByRole('button', { name: '영역 안', exact: true }).click()
  await page.getByRole('slider', { name: '경계 지킴' }).focus()
  await page.mouse.move(...xy(320, 400))
  await page.keyboard.down('d')
  await page.mouse.move(...xy(850, 400), { steps: 5 })
  await expect.poll(() => red(page, 430, 400)).toBeLessThan(240)
  expect(await red(page, 730, 400)).toBe(255)
  await page.keyboard.press('Escape')
  await page.keyboard.up('d')
  await expect.poll(() => red(page, 430, 400)).toBe(255)
  expect(await save(page)).toEqual([])
  await page.keyboard.press('d')
  await expect.poll(() => red(page, 850, 400)).toBeLessThan(240)
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([])
})

test('leaving the paper ends the keyboard stroke and blur cancels without affecting mouse drawing', async ({
  page,
}) => {
  const { xy, drag } = await setup(page)
  await page.keyboard.press('p')
  await page.mouse.move(...xy(400, 400))
  await page.keyboard.down('d')
  await page.mouse.move(...xy(500, 400))
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.keyboard.up('d')
  await page.mouse.move(...xy(200, 200))
  await page.keyboard.down('d')
  await page.mouse.move(...xy(450, 200))
  await page.mouse.move(5, 5)
  await page.mouse.move(...xy(700, 600))
  await page.keyboard.up('d')
  await drag(200, 700, 800, 700)
  const items = await save(page)
  expect(items).toHaveLength(2)
  expect(items[0].points.at(-1).x).toBeCloseTo(450, 0)
  expect(items[1].points.at(-1).x).toBeCloseTo(800, 0)
})

test('the hold key leaves text fields alone and draws sketch lines only on paper', async ({ page }) => {
  const { xy } = await setup(page)
  await page.keyboard.press('p')
  await page.locator('#dock .active').click()
  await page.locator('.brush-library summary').click()
  const preset = page.getByLabel('프리셋 이름')
  await preset.fill('test')
  await page.mouse.move(...xy(400, 400))
  await page.keyboard.press('d')
  await expect(preset).toHaveValue('testd')
  await page.locator('#art').focus()
  await page.mouse.move(5, 5)
  await page.keyboard.press('d')
  expect(await save(page)).toEqual([])
  await page.keyboard.press('b')
  await page.mouse.move(...xy(200, 300))
  await page.keyboard.down('d')
  await page.mouse.move(...xy(700, 300), { steps: 5 })
  await page.keyboard.up('d')
  await expect(page.locator('[data-divider]')).toHaveCount(1)
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-divider]')).toHaveCount(0)
})

test('a saved D tool shortcut survives migration and the hold key is configurable', async ({ page }) => {
  const { xy } = await setup(page)
  await expect(page.locator('#status')).toHaveAttribute('title', /저장됨/)
  await page.evaluate(() =>
    localStorage.setItem(
      'hydraw-shortcuts',
      JSON.stringify({
        transform: 'V',
        sketch: 'B',
        pen: 'D',
        fill: 'F',
        touch: 'R',
        text: 'T',
        wash: 'W',
        eraser: 'E',
      }),
    ),
  )
  await page.reload()
  await page.locator('#utility [data-action=help]').click()
  await page.getByText('도구 단축키 변경').click()
  const field = page.locator('#modal input[name=draw]')
  await expect(field).not.toHaveValue('D')
  await field.fill('Q')
  await page.getByRole('button', { name: '적용', exact: true }).click()
  await page.reload()
  await expect(page.locator('#art')).toHaveAttribute('aria-keyshortcuts', 'Q')
  await page.mouse.move(...xy(400, 500))
  await page.keyboard.press('d')
  await expect(page.locator('#dock .active')).toContainText('펜')
  await page.keyboard.press('q')
  expect(await save(page)).toHaveLength(1)
})
