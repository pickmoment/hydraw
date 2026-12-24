import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { setup, save, toolOptions } from './canvas-helpers.js'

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

test('an erased boundary can be reshaped and resized independently on a transformed object', async ({
  page,
}) => {
  const { click } = await setup(page, shapes)
  await page.keyboard.press('e')
  await click(265, 320)
  await click(335, 380)
  const [red, blue] = await save(page)
  expect(blue.cuts).toHaveLength(2)

  await page.keyboard.press('v')
  await click(235, 350)
  await page.locator('#dock .tool.active').click()
  await page.getByRole('button', { name: '지운 영역 편집', exact: true }).click()
  const pass = page.getByRole('combobox', { name: '지우개 획 선택' })
  await expect(pass).toHaveValue('1')
  await pass.selectOption('0')
  await expect(page.locator('[data-cut-outline]')).toHaveAttribute('d', blue.cuts[0])
  const first = await page.locator('[data-handle=node]').first().boundingBox()
  const x = first.x + first.width / 2
  const y = first.y + first.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 12, y - 8, { steps: 4 })
  await page.mouse.up()
  const reshaped = await save(page)
  expect(reshaped[1].cuts[0]).not.toBe(blue.cuts[0])
  expect(reshaped).toEqual([red, { ...blue, cuts: [reshaped[1].cuts[0], blue.cuts[1]] }])

  await toolOptions(page)
  const width = page.getByRole('slider', { name: '지운 영역 너비' })
  const oldWidth = Number(await width.inputValue())
  await width.press('PageUp')
  await width.blur()
  expect(Number(await width.inputValue())).toBeGreaterThan(oldWidth)
  const resized = await save(page)
  expect(resized[1].cuts[0]).not.toBe(reshaped[1].cuts[0])
  expect(resized).toEqual([red, { ...blue, cuts: [resized[1].cuts[0], blue.cuts[1]] }])
  await toolOptions(page)
  await page.getByRole('button', { name: '지운 영역 편집 완료' }).click()
  await expect(page.locator('[data-cut-outline]')).toHaveCount(0)
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual(reshaped)
  await page.keyboard.press('Control+Shift+z')
  await page.waitForSelector('#status[title*=저장됨]')
  await page.reload()
  await page.locator('#art').waitFor()
  expect(await save(page)).toEqual(resized)
})

test('erase boundaries share node insertion, node types, deletion and curve simplification', async ({
  page,
}) => {
  const { click } = await setup(page, shapes)
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const project = JSON.parse(await readFile(await file.path(), 'utf8'))
  const ref = project.frames[project.index].layers.flatMap((layer) => layer.items).at(-1)
  const [, item] = project.items.find(([id]) => id === ref)
  item.cuts = ['M20 20H25H30H35H40H45H50V45H45H40H35H30H25H20Z', 'M63 63H80V80H63Z']
  await page.locator('#file').setInputFiles({
    name: 'erase-nodes.hydraw',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  })
  await page.locator('#go').click()
  await click(225, 350)
  await page.locator('#dock .tool.active').click()
  const button = (name) => page.getByRole('button', { name, exact: true })
  await button('지운 영역 편집').click()
  await page.getByRole('combobox', { name: '지우개 획 선택' }).selectOption('0')
  const nodes = page.locator('#overlay [data-handle=node]')
  const initial = await nodes.count()
  expect(initial).toBeGreaterThan(4)
  await button('노드 추가').click()
  await click(300, 310)
  await expect(nodes).toHaveCount(initial + 1)
  await page.locator('#dock .tool.active').click()
  await button('곡선 노드').click()
  await button('직선 노드').click()
  await button('노드 삭제').click()
  await expect(nodes).toHaveCount(initial)

  const strength = page.getByRole('slider', { name: '단순화 강도' })
  await strength.press('End')
  await strength.blur()
  const before = await save(page)
  await toolOptions(page)
  await expect(button('노드 줄이기')).toBeEnabled()
  await button('노드 줄이기').click()
  await expect(nodes).toHaveCount(4)
  const after = await save(page)
  expect(after[1].cuts[0]).not.toBe(before[1].cuts[0])
  expect(after).toEqual([before[0], { ...before[1], cuts: [after[1].cuts[0], item.cuts[1]] }])
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual(before)
})

test('an off-center hole rotates and scales with a circle, then accepts a pen stroke', async ({
  page,
}) => {
  const { click, color } = await setup(page, '<circle cx="400" cy="350" r="70" fill="#ff929d"/>')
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
  await page.keyboard.press('p')
  await color(1)
  await click(...map(435))
  await expect.poll(sample).toEqual(['pink', 'pink'])
})
