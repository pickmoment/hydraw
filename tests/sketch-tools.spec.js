import { test, expect } from '@playwright/test'
import { setup, toolOptions, savedProject } from './canvas-helpers.js'
import { editablePath } from '../src/geometry/curves.js'

const button = (p, name) => p.getByRole('button', { name, exact: true })
const quick = (p, name) => button(p.locator('#sketch-actions'), name)
const guides = (p) => p.locator('[data-divider]')
const paths = (p) => guides(p).evaluateAll((lines) => lines.map((l) => l.getAttribute('d')))
const nodes = (d) => editablePath(d)[0].nodes

async function start(page, offline = false) {
  const canvas = await setup(page, '', offline)
  await page.keyboard.press('b')
  await button(page, '직선').click()
  return canvas
}

test('extend, join, split, duplicate, delete and undo from the guide bar', async ({ page }) => {
  const { drag, click } = await start(page, true)
  await drag(200, 450, 400, 450)
  await drag(950, 450, 750, 450)
  const original = await paths(page)
  await click(300, 450)
  await quick(page, '이어 그리기').click()
  await expect(page.locator('[data-sketch-end]')).toHaveCount(2)
  await drag(400, 450, 748, 450)
  await expect(guides(page)).toHaveCount(1)
  const joined = nodes((await paths(page))[0])
  expect(joined.at(-1).x).toBeCloseTo(950, 0)
  await click(600, 450)
  await quick(page, '분할').click()
  await click(550, 450)
  await expect(guides(page)).toHaveCount(2)
  const split = await paths(page)
  expect(nodes(split[1])[0].x).toBeCloseTo(550, 0)
  await click(700, 450)
  await quick(page, '복제').click()
  await expect(guides(page)).toHaveCount(3)
  await quick(page, '삭제').click()
  expect(await paths(page)).toEqual(split)
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z')
  expect(await paths(page)).toEqual(original)
})

test('redraw replaces just the touched interval, and missing the line cancels', async ({ page }) => {
  const { xy, drag, click } = await start(page)
  await drag(200, 450, 950, 450)
  const original = await paths(page)
  await click(500, 450)
  await quick(page, '다시 그리기').click()
  await drag(300, 450, 500, 200)
  expect(await paths(page)).toEqual(original)
  await page.mouse.move(...xy(300, 450))
  await page.mouse.down()
  await page.mouse.move(...xy(500, 250))
  await page.mouse.move(...xy(700, 450))
  await page.mouse.up()
  const changed = nodes((await paths(page))[0])
  expect(changed[0].x).toBeCloseTo(200, 0)
  expect(changed.at(-1).x).toBeCloseTo(950, 0)
  expect(Math.min(...changed.map((n) => n.y))).toBeCloseTo(250, 0)
  await page.keyboard.press('Control+z')
  expect(await paths(page)).toEqual(original)
})

test('temporary eraser works from X and from the floating button then resumes drawing', async ({
  page,
}) => {
  const { xy, drag, click } = await start(page)
  await drag(200, 450, 950, 450)
  await drag(600, 300, 600, 700)
  await page.keyboard.down('x')
  await click(400, 450)
  await page.keyboard.up('x')
  expect(nodes((await paths(page))[0])[0].x).toBeCloseTo(600, 0)
  await drag(200, 600, 400, 600)
  await expect(guides(page)).toHaveCount(3)
  await button(page, '임시 지우개').hover()
  await page.mouse.down()
  await page.mouse.move(...xy(300, 600), { steps: 6 })
  await expect(page.locator('[data-divider-section]')).toHaveCount(1)
  await page.mouse.up()
  await expect(guides(page)).toHaveCount(2)
  await expect(button(page, '직선')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, '임시 지우개')).toHaveAttribute('aria-pressed', 'false')
})

test('gap check previews single and batch connections and keeps original paths intact', async ({
  page,
}) => {
  const { click, drag } = await start(page)
  await page.getByLabel('끝점 자동 맞춤').uncheck()
  for (const y of [300, 600]) {
    await drag(200, y, 500, y)
    await drag(506, y, 900, y)
  }
  const original = await paths(page)
  await button(page, '틈새 찾기').click()
  await expect(page.locator('[data-sketch-gap]')).toHaveCount(4)
  await expect(page.locator('[data-sketch-open]')).toHaveCount(4)
  expect(await paths(page)).toEqual(original)
  await click(503, 300)
  await expect(guides(page)).toHaveCount(5)
  await expect(page.locator('[data-sketch-gap]')).toHaveCount(2)
  await page.keyboard.press('Control+z')
  await button(page, '틈새 찾기').click()
  await quick(page, '모두 연결').click()
  const { layers } = await savedProject(page)
  expect(layers[0].dividers).toHaveLength(6)
  expect(layers[0].dividers.slice(0, 4)).toEqual(original)
  await page.keyboard.press('Control+z')
  expect(await paths(page)).toEqual(original)
})

test('sweep selection previews deduplication, supports cancellation, and applies once', async ({
  page,
}) => {
  const { drag } = await start(page)
  await drag(200, 300, 950, 300)
  await drag(950, 300, 200, 300)
  await drag(200, 600, 950, 600)
  const original = await paths(page)
  await button(page, '쓸어 선택').click()
  await drag(550, 150, 550, 700)
  await expect(page.locator('[data-divider][data-selected]')).toHaveCount(3)
  await quick(page, '선 정리').click()
  await expect(page.locator('#sketch-actions')).toContainText('1개 삭제')
  expect(await paths(page)).toEqual(original)
  await quick(page, '뒤로').click()
  await quick(page, '선 정리').click()
  await quick(page, '적용').click()
  await expect(guides(page)).toHaveCount(2)
  await page.keyboard.press('Control+z')
  expect(await paths(page)).toEqual(original)
})

test('batch simplification and endpoint alignment are previewed before one history step', async ({
  page,
}) => {
  const { drag, xy } = await start(page)
  await page.getByLabel('끝점 자동 맞춤').uncheck()
  await drag(200, 200, 600, 200)
  await drag(605, 200, 900, 200)
  await button(page, '쓸어 선택').click()
  await drag(400, 100, 400, 280)
  const initial = await paths(page)
  await quick(page, '끝점 맞춤').click()
  expect(await paths(page)).toEqual(initial)
  await quick(page, '적용').click()
  const aligned = await paths(page)
  expect(nodes(aligned[0]).at(-1).x).toBeCloseTo(nodes(initial[1])[0].x, 1)
  expect(aligned[1]).toBe(initial[1])
  await button(page, '자유곡선').click()
  for (const y of [400, 650]) {
    for (let i = 0; i <= 50; i++) {
      await page.mouse.move(...xy(200 + 16 * i, y + Math.sin((i * Math.PI) / 12.5) * 60))
      if (!i) await page.mouse.down()
    }
    await page.mouse.up()
  }
  const before = await paths(page)
  await button(page, '쓸어 선택').click()
  await drag(600, 300, 600, 770)
  await quick(page, '간략화').click()
  expect(await paths(page)).toEqual(before)
  await quick(page, '적용').click()
  const after = await paths(page)
  expect(after.slice(0, 2)).toEqual(aligned)
  for (const i of [2, 3]) expect(nodes(after[i]).length).toBeLessThan(nodes(before[i]).length)
  await page.keyboard.press('Control+z')
  expect(await paths(page)).toEqual(before)
})

test('holding freehand previews a rectangle and moving again removes the shape preview', async ({
  page,
}) => {
  const { xy } = await setup(page)
  await page.keyboard.press('b')
  const preview = page.locator('[data-held-shape]')
  for (const resume of [false, true]) {
    await page.mouse.move(...xy(300, 250))
    await page.mouse.down()
    for (const p of [
      [800, 250],
      [800, 650],
      [300, 650],
      [300, 250],
    ])
      await page.mouse.move(...xy(...p), { steps: 5 })
    await expect(preview).toHaveCount(1)
    if (resume) {
      await page.mouse.move(...xy(440, 420))
      await expect(preview).toHaveCount(0)
    }
    await page.mouse.up()
    const contour = editablePath((await paths(page)).at(-1))[0]
    expect(contour.closed).toBe(!resume)
    if (!resume) expect(contour.nodes).toHaveLength(4)
  }
})

test('holding a pentagram and an arc commits editable star and arc guides', async ({ page }) => {
  const { xy } = await setup(page, '', true)
  await page.keyboard.press('b')
  async function hold(sample, count) {
    for (let i = 0; i <= count; i++) {
      await page.mouse.move(...xy(...sample(i / count)), { steps: i && count === 5 ? 6 : 1 })
      if (!i) await page.mouse.down()
    }
    const preview = page.locator('[data-held-shape]')
    await expect(preview).toBeVisible()
    const d = await preview.getAttribute('d')
    await page.mouse.up()
    const stored = editablePath((await paths(page)).at(-1))[0]
    const expected = editablePath(d)[0]
    expect(stored.nodes).toHaveLength(expected.nodes.length)
    for (const [i, node] of stored.nodes.entries()) {
      expect(node.x).toBeCloseTo(expected.nodes[i].x, 2)
      expect(node.y).toBeCloseTo(expected.nodes[i].y, 2)
    }
    return stored
  }
  const star = await hold(
    (t) => [300 + 180 * Math.sin(4 * Math.PI * t), 450 - 180 * Math.cos(4 * Math.PI * t)],
    5,
  )
  expect(star.closed).toBe(true)
  expect(star.nodes).toHaveLength(10)
  const arc = await hold(
    (t) => [830 + 180 * Math.cos(Math.PI * t), 450 - 180 * Math.sin(Math.PI * t)],
    22,
  )
  expect(arc.closed).toBe(false)
  expect(arc.nodes.length).toBeLessThanOrEqual(4)
  await page.keyboard.press('Control+z')
  await expect(guides(page)).toHaveCount(1)
})

test('narrow screen keeps the edit bar within the workspace and opens simplification', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { drag, click } = await setup(page)
  await page.keyboard.press('b')
  await drag(200, 450, 1000, 450)
  await click(250, 450)
  const bar = page.locator('#sketch-actions')
  await expect(bar).toBeVisible()
  const box = await bar.boundingBox()
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  await quick(page, '간략화').click()
  await expect(page.getByRole('slider', { name: '단순화 강도' })).toBeVisible()
  await page.locator('#panel').getByTitle('닫기').click()
  await toolOptions(page)
  await button(page, '쓸어 선택').click()
  await expect(bar).toContainText('쓸어 선택')
})
