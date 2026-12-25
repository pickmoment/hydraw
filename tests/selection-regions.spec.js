import { test, expect } from '@playwright/test'
import { setup, save } from './canvas-helpers.js'
const shapes =
  '<rect x="200" y="250" width="160" height="200" fill="#2695ff"/><circle cx="550" cy="350" r="85" fill="#ffad38"/><rect x="850" y="350" width="100" height="120" fill="#225566"/>'
test('dragging the space between selected shapes moves both, while clicking clears', async ({
  page,
}) => {
  const { drag, click } = await setup(page, shapes)
  const art = page.locator('#art')
  const original = await save(page)
  await drag(150, 210, 700, 520)
  await expect(page.locator('#selection')).toContainText('2개 선택')
  const box = await art.boundingBox()
  const at = (x, y) => [box.x + (box.width * x) / 1200, box.y + (box.height * y) / 900]
  await page.mouse.move(...at(418, 350))
  await expect(art).toHaveCSS('cursor', 'move')
  await drag(418, 350, 518, 410)
  await expect(page.locator('#selection')).toContainText('2개 선택')
  const moved = await save(page)
  for (let n = 0; n < 2; n++) {
    expect(moved[n].m[4] - original[n].m[4]).toBeCloseTo(100, 0)
    expect(moved[n].m[5] - original[n].m[5]).toBeCloseTo(60, 0)
  }
  expect(moved[2]).toEqual(original[2])
  await click(518, 410)
  await expect(page.locator('#overlay [data-handle]')).toHaveCount(0)
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual(original)
})

test('a tiny hollow selection can be moved from its center without resizing', async ({ page }) => {
  const { drag } = await setup(
    page,
    '<rect x="490" y="390" width="12" height="12" stroke="#172938" stroke-width="1" fill="none"/>',
  )
  const [before] = await save(page)
  await drag(420, 330, 540, 460)
  await expect(page.locator('[data-handle=scale]')).toHaveCount(4)
  await drag(496, 396, 596, 436)
  const [after] = await save(page)
  expect(after.m.slice(0, 4)).toEqual(before.m.slice(0, 4))
  expect(after.m[4] - before.m[4]).toBeCloseTo(100, 0)
  expect(after.m[5] - before.m[5]).toBeCloseTo(40, 0)
})

test('select, shift toggle, marquee, persist group, move, duplicate, recolor, ungroup and delete', async ({
  page,
}, info) => {
  const { click, drag, color } = await setup(page, shapes, true)
  const bar = page.locator('#selection')
  await click(280, 350)
  await page.keyboard.down('Shift')
  await click(550, 350)
  await expect(bar).toContainText('2개 선택')
  await click(550, 350)
  await page.keyboard.up('Shift')
  await expect(bar).toBeHidden()
  await drag(150, 210, 700, 520)
  await expect(bar).toBeVisible()
  await page.screenshot({ path: info.outputPath('selection.png') })
  await bar.getByText('그룹화', { exact: true }).click()
  await expect(bar.getByText('그룹 해제')).toBeVisible()
  const original = await save(page)
  expect(original[0].groups).toEqual(original[1].groups)
  expect(original[0].groups).toHaveLength(1)
  expect(original[2].groups).toBeUndefined()
  await page.waitForSelector('#status[title*=저장됨]')
  await page.reload()
  await page.locator('#art').waitFor()
  await page.keyboard.press('v')
  await drag(280, 350, 380, 400)
  await expect(bar).toBeVisible()
  await page.keyboard.press('Shift+ArrowRight')
  await color(1)
  const moved = await save(page)
  for (let i = 0; i < 2; i++) {
    expect(moved[i].fill).toBe('#ff929d')
    expect(moved[i].m[4] - original[i].m[4]).toBeCloseTo(110, 0)
    expect(moved[i].m[5] - original[i].m[5]).toBeCloseTo(50, 0)
  }
  expect(moved[2]).toEqual(original[2])
  await page.keyboard.press('Control+d')
  const duplicate = await save(page)
  expect(duplicate).toHaveLength(5)
  expect(duplicate[3].groups).toEqual(duplicate[4].groups)
  expect(duplicate[3].groups).not.toEqual(duplicate[0].groups)
  await page.keyboard.press('Delete')
  expect(await save(page)).toEqual(moved)
  await click(390, 400)
  await page.keyboard.press('Control+Shift+g')
  await page.keyboard.press('Escape')
  await click(390, 400)
  await page.keyboard.press('Delete')
  const remaining = await save(page)
  expect(remaining).toHaveLength(2)
  expect(remaining[0].groups).toBeUndefined()
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+a')
  await expect(bar).toContainText('3개 선택')
})
test('scale and rotate a multi-selection around a shared anchor', async ({ page }) => {
  await setup(page, shapes)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+g')
  const handles = page.locator('#overlay circle')
  await expect(handles).toHaveCount(5)
  async function pull(index, dx, dy) {
    const { x, y, width, height } = await handles.nth(index).boundingBox()
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    await page.mouse.move(x + width / 2 + dx, y + height / 2 + dy, { steps: 4 })
    await page.mouse.up()
  }
  await pull(2, -80, -25)
  const scaled = await save(page)
  expect(scaled[0].m[0]).toBeLessThan(0.95)
  await pull(4, 65, 20)
  const rotated = await save(page)
  for (const i of rotated) {
    expect(i.m).toEqual(rotated[0].m)
    expect(Math.abs(i.m[1])).toBeGreaterThan(0.1)
    expect(Math.hypot(i.m[0], i.m[1])).toBeCloseTo(scaled[0].m[0])
  }
})
test('visible strokes divide a transformed SVG fill, whole selection resets it', async ({ page }) => {
  const { click, color } = await setup(
    page,
    '<g transform="translate(100 100) scale(2)"><rect x="50" y="60" width="260" height="190" fill="#111111"/><path d="M180 20V300" fill="none" stroke="black" stroke-width="7"/></g>',
  )
  await page.keyboard.press('f')
  await color(1)
  await click(320, 420)
  const read = () =>
    page.locator('#art').evaluate((c) =>
      [320, 460, 575].map((x) => {
        const [r, g, b] = c
          .getContext('2d')
          .getImageData((x * c.width) / 1200, (420 * c.height) / 900, 1, 1).data
        return r > 200 ? 'pink' : b > 180 ? 'blue' : 'ink'
      }),
    )
  await expect.poll(read).toEqual(['pink', 'ink', 'ink'])
  const painted = await save(page)
  expect(painted[0].patches).toHaveLength(1)
  await color(3)
  await click(320, 420)
  await expect.poll(read).toEqual(['blue', 'ink', 'ink'])
  expect((await save(page))[0].patches).toHaveLength(1)
  await page.keyboard.press('v')
  await click(320, 420)
  await color(1)
  await expect.poll(read).toEqual(['pink', 'ink', 'pink'])
  expect((await save(page))[0].patches).toBeUndefined()
})
test('fill part of editable text without converting, split and preserve the colors', async ({
  page,
}) => {
  const { click, color } = await setup(page)
  await page.keyboard.press('t')
  await click(200, 250)
  await page.locator('#text-editor').fill('안녕')
  await page.getByLabel('글자 크기').fill('100')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('#text-editor')).toHaveCount(0)
  await page.locator('#dock .tool.active').click()
  await expect(page.locator('.text-sample')).toBeVisible()
  await page.keyboard.press('f')
  await color(1)
  await click(230, 291)
  const [item] = await save(page)
  expect(item.text.value).toBe('안녕')
  expect(item.contourFills.filter((v) => v === '#ff929d')).toHaveLength(2)
  await page.keyboard.press('v')
  await click(230, 291)
  await page.locator('#dock .tool.active').click()
  await page.getByRole('button', { name: '글자별로 분리' }).click()
  await page.getByRole('button', { name: '벡터로 변환' }).click()
  const [first, second] = await save(page)
  expect(first.contourFills.filter((v) => v === '#ff929d')).toHaveLength(2)
  expect(second.contourFills).toBeUndefined()
})
