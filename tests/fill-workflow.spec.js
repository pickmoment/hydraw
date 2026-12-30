import { test, expect } from '@playwright/test'
import { setup, save, savedProject, openProjectFile, currentFrame } from './canvas-helpers.js'

const boxes =
  '<rect x="140" y="200" width="280" height="500" fill="#223344"/><rect x="780" y="200" width="280" height="500" fill="#445566"/>'
const button = (page, name) =>
  page.locator('#properties').getByRole('button', { name, exact: true }).click()
async function change(page, name, n) {
  const field = page.getByLabel(name + ' 값', { exact: true })
  await field.fill(String(n))
  await field.press('Enter')
}
async function point(page, x, y) {
  const box = await page.locator('#art').boundingBox()
  return [box.x + (x * box.width) / 1200, box.y + (y * box.height) / 900]
}
test('hover is read-only and a single drag across cells paints one coat per cell and undoes as one step', async ({
  page,
}) => {
  await setup(page, '', true)
  const { data } = await savedProject(page)
  const frame = data.records[data.index].frame
  frame.layers[0].dividers = ['M120 200H1080V700H120Z', 'M440 200V700', 'M760 200V700']
  await openProjectFile(page, data)
  await page.keyboard.press('f')
  await button(page, '덧칠하기')
  const start = await point(page, 220, 400),
    end = await point(page, 960, 400)
  await page.mouse.move(...start)
  const outline = page.locator('[data-fill-preview-area]')
  await expect(outline).toHaveCount(1)
  const d = await outline.getAttribute('d')
  expect(await save(page)).toEqual([])
  await page.mouse.down()
  await page.mouse.move(...end)
  await page.mouse.move(...start)
  await page.mouse.up()
  const filled = await save(page)
  expect(filled).toHaveLength(3)
  expect(filled[0].d).toEqual(d)
  await change(page, '덧칠 농도', 80)
  expect(await save(page)).toEqual(filled)
  for (const i of filled) {
    expect(i.coatOpacity).toEqual(0.4)
    expect(i.underpaint).toBeUndefined()
  }
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([])
  await page.keyboard.press('Control+y')
  expect(await save(page)).toEqual(filled)
})

test('material and face look copy and edit, layer appearance and document finish survive import', async ({
  page,
}) => {
  const { click, color } = await setup(page, boxes)
  await page.keyboard.press('f')
  await color(3)
  await button(page, '먹물')
  await page.locator('.fill-grain summary').click()
  await change(page, '재료 결 크기', 135)
  await change(page, '재료 결 방향', 35)
  await change(page, '먹물 고임', 60)
  await page.locator('.fill-look summary').click()
  await button(page, '점묘화')
  await change(page, '면 화풍 강도', 72)
  await click(260, 400)
  await expect(page.getByRole('button', { name: '채색 편집 완료' })).toHaveCount(0)
  await button(page, '기본')
  await button(page, '기본 면 화풍')
  await button(page, '면 스타일 복사')
  await click(260, 400)
  await click(900, 400)
  const first = await save(page)
  for (const i of first)
    expect(i).toMatchObject({
      medium: 'ink',
      grainScale: 1.35,
      grainAngle: 35,
      character: 0.6,
      look: 'dots',
      lookStrength: 0.72,
    })
  await button(page, '칠한 면 편집')
  await click(900, 400)
  await button(page, '선형')
  await button(page, '목탄')
  const changed = await save(page)
  expect(changed[1]).toMatchObject({ medium: 'charcoal', gradient: { type: 'linear' } })
  expect(changed[0]).toEqual(first[0])
  await button(page, '단색')
  await button(page, '채색 편집 완료')
  await page.locator('#side [data-action="panel:board"]').click()
  await page.locator('#panel .whole-look summary').click()
  await page.locator('#panel').getByRole('button', { name: '동화책', exact: true }).click()
  await change(page, '그림 전체 화풍 강도', 63)
  const { data } = await savedProject(page)
  const before = currentFrame(data)
  expect(before).toMatchObject({ look: 'storybook', lookStrength: 0.63 })
  expect(before.layers.at(-1).items[1].gradient).toBeUndefined()
  await openProjectFile(page, data)
  const reopened = currentFrame((await savedProject(page)).data)
  expect(reopened.look).toBe('storybook')
  expect(reopened.lookStrength).toBe(0.63)
  expect(reopened.layers.at(-1).items).toEqual(before.layers.at(-1).items)
})

test('symmetry leaves both fills intact until a gradient is picked for editing', async ({ page }) => {
  const { drag, click } = await setup(page, boxes)
  await page.keyboard.press('f')
  await button(page, '수채화')
  await page.getByRole('button', { name: '대칭', exact: true }).click()
  await page.getByRole('button', { name: '켬', exact: true }).click()
  await click(260, 400)
  const filled = await save(page)
  for (const i of filled) expect(i.medium).toBe('watercolor')
  await button(page, '유화')
  await change(page, '재료 강도', 91)
  expect(await save(page)).toEqual(filled)
  await button(page, '선형')
  await drag(260, 400, 268, 400)
  const gradients = await save(page)
  for (const i of gradients) expect(i).toMatchObject({ medium: 'oil', strength: 0.91 })
  expect(gradients[1].gradient.x1).toBeCloseTo(940, 0)
  expect(gradients[1].gradient.x2).toBeCloseTo(932, 0)
  await change(page, '끝 불투명도', 30)
  await button(page, '방사형')
  expect(await save(page)).toEqual(gradients)
  await click(320, 400)
  await drag(268, 400, 350, 400)
  const [left, right] = await save(page)
  expect(left.gradient.x1).toBeCloseTo(260, 0)
  expect(left.gradient.x2).toBeCloseTo(350, 0)
  expect(right).toEqual(gradients[1])
})

test('protected outline remains intact and a new paint layer sits below it', async ({ page }) => {
  const { click } = await setup(
    page,
    '<rect x="200" y="200" width="800" height="500" fill="none" stroke="#000000" stroke-width="15"/>',
  )
  await page.keyboard.press('f')
  await page.locator('.fill-options summary').click()
  await page.getByRole('checkbox', { name: '선화 보호' }).check()
  const before = await save(page)
  await click(200, 400)
  expect(await save(page)).toEqual(before)
  await button(page, '선화 아래 채색 레이어 추가')
  await click(300, 400)
  const { layers } = await savedProject(page)
  expect(layers.at(-1).items).toEqual(before)
  expect(layers.at(-2).items).toHaveLength(1)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual(before)
})

test('artwork area check proposes a working tolerance without changing the line or applying color', async ({
  page,
}) => {
  const { click } = await setup(
    page,
    '<path d="M590 200H200V700H1000V200H610" stroke="#445566" stroke-width="8" fill="none"/>',
  )
  await page.keyboard.press('f')
  await button(page, '그림')
  const initial = await save(page)
  await button(page, '영역 확인')
  await click(450, 400)
  const proposed = page.locator('.gap-check .primary')
  await expect(proposed).toBeVisible()
  const path = await page.locator('[data-area-preview]').getAttribute('d')
  await proposed.click()
  expect(await save(page)).toEqual(initial)
  await click(450, 400)
  const items = await save(page)
  expect(items[0]).toEqual(initial[0])
  expect(items[1].d).toBe(path)
})

test('an unsuccessful sketch fill marks both gaps and a grouped repair is reversible', async ({
  page,
}) => {
  const { click } = await setup(page)
  const { data } = await savedProject(page)
  const dividers = ['M200 200H900V444', 'M900 448V700H200V204']
  data.records[data.index].frame.layers[0].dividers = dividers
  await openProjectFile(page, data)
  await page.keyboard.press('f')
  await button(page, '밑그림')
  await click(450, 430)
  await expect(page.locator('[data-gap-marker]')).toHaveCount(2)
  await button(page, '영역 확인')
  await click(450, 430)
  const bar = page.locator('.gap-check')
  await bar.getByText('연결 미리보기').click()
  await bar.getByText('틈 2곳 연결 적용').click()
  expect((await savedProject(page)).layers[0].dividers).toHaveLength(4)
  await page.keyboard.press('Control+z')
  expect((await savedProject(page)).layers[0].dividers).toEqual(dividers)
})

test.describe('phone fill', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test('long press only previews and a second finger cancels a live drag', async ({ page }) => {
    await setup(page, boxes, true)
    await page.keyboard.press('f')
    const before = await save(page)
    const cdp = await page.context().newCDPSession(page)
    const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    const [x, y] = await point(page, 300, 420)
    const [right] = await point(page, 870, 420)
    const a = { x, y, id: 1 },
      b = { x: right, y, id: 1 }
    await touch('touchStart', a)
    await expect(page.locator('[data-fill-preview-area]')).toHaveCount(1)
    await touch('touchEnd')
    expect(await save(page)).toEqual(before)
    await touch('touchStart', a)
    await touch('touchMove', b)
    await touch('touchStart', b, { ...a, id: 2 })
    await touch('touchEnd')
    expect(await save(page)).toEqual(before)
    await page.touchscreen.tap(x, y)
    expect((await save(page))[0].fill).not.toEqual(before[0].fill)
  })
})
