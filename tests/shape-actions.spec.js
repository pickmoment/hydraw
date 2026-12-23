import { test, expect } from '@playwright/test'
import { setup, save, toolOptions } from './canvas-helpers.js'

async function sample(page, xs) {
  return page.locator('#art').evaluate(
    (canvas, xs) =>
      xs.map((x) => {
        const [r, g, b] = canvas
          .getContext('2d')
          .getImageData((x * canvas.width) / 1200, (350 * canvas.height) / 900, 1, 1).data
        return g > 220 ? 'white' : r > 180 ? 'pink' : b > 150 ? 'blue' : 'ink'
      }),
    xs,
  )
}

test('a partial cut bakes into a path and separates along the cut with undoable local color', async ({
  page,
}) => {
  const { drag, click, color } = await setup(
    page,
    '<rect x="200" y="250" width="300" height="200" fill="#0022df" transform="translate(50 0)"/>',
    true,
  )
  const colors = () => sample(page, [300, 400, 500, 800])
  await page.keyboard.press('e')
  await drag(400, 260, 400, 490)
  await page.keyboard.press('f')
  await color(1)
  await click(300, 350)
  await expect.poll(colors).toEqual(['pink', 'white', 'blue', 'white'])
  const original = await save(page)
  expect(original[0].cuts).toHaveLength(1)
  await page.keyboard.press('v')
  await click(300, 350)
  await toolOptions(page)
  await page.getByRole('button', { name: '형상 확정', exact: true }).click()
  const [baked] = await save(page)
  expect(baked.cuts).toBeUndefined()
  expect(baked.m).toEqual(original[0].m)
  expect(baked.d.match(/M/g)).toHaveLength(2)
  await expect.poll(colors).toEqual(['pink', 'white', 'blue', 'white'])
  await page.getByRole('button', { name: '떨어진 면 분리' }).click()
  expect(await save(page)).toHaveLength(2)
  await drag(500, 350, 800, 350)
  await expect.poll(colors).toEqual(['pink', 'white', 'white', 'blue'])
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual(original)
  await expect.poll(colors).toEqual(['pink', 'white', 'blue', 'white'])
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+Shift+z')
  await page.waitForSelector('#status[title*=저장됨]')
  await page.reload()
  await expect.poll(colors).toEqual(['pink', 'white', 'white', 'blue'])
})

test('a pen can be separated directly and undo returns its editable samples', async ({ page }) => {
  const { drag, click } = await setup(page)
  await page.keyboard.press('p')
  await drag(200, 350, 600, 350)
  await page.keyboard.press('e')
  await click(400, 350)
  await page.keyboard.press('v')
  await click(300, 350)
  await toolOptions(page)
  await page.getByRole('button', { name: '떨어진 면 분리' }).click()
  const parts = await save(page)
  expect(parts).toHaveLength(2)
  expect(parts.every((i) => !i.points && !i.cuts)).toBe(true)
  await page.keyboard.press('Control+z')
  const [pen] = await save(page)
  expect(pen.points.length).toBeGreaterThan(1)
  expect(pen.cuts).toHaveLength(1)
  await expect.poll(() => sample(page, [300, 400, 500])).toEqual(['ink', 'white', 'ink'])
})
