import { expect, test } from '@playwright/test'
import { setup, savedProject, openProjectFile } from './canvas-helpers.js'

const choice = (page, name) =>
  page.locator('.wash-panel:visible').getByRole('button', { name, exact: true }).click()
async function medium(page, name) {
  await page.locator('.studio-current').click()
  await page.locator('#studio-media').getByRole('button', { name, exact: true }).click()
  await expect(page.locator('.studio-current')).toHaveText(name)
}

test('studio opens the mannequin as a guide and returns from freehand sketching', async ({ page }) => {
  await setup(page)
  await page.keyboard.press('w')
  await medium(page, '동양화')
  await page.locator('.studio-guide-settings summary').click()
  await choice(page, '인체 모형')
  await page.locator('[data-figure-mode=skeleton]').click()
  await page.locator('[data-figure-apply]').click()
  await expect(page.locator('[data-divider]').first()).toBeAttached()
  await expect(page.locator('#dock .tool.active')).toHaveText('화실')
  await expect(page.locator('.studio-current')).toHaveText('동양화')
  if (await page.locator('.studio-guide-settings:not([open])').count())
    await page.locator('.studio-guide-settings summary').click()
  await choice(page, '직접 그리기')
  await page.getByRole('button', { name: '화실로 돌아가기' }).click()
  await expect(page.locator('.studio-current')).toHaveText('동양화')
})
async function value(page, name, n) {
  const number = page
    .locator('.wash-panel:visible')
    .getByRole('spinbutton', { name: name + ' 값', exact: true })
  await number.fill(String(n))
  await number.press('Enter')
}
async function coverage(page, x, y) {
  return page.locator('#art').evaluate(
    (canvas, { x, y }) => {
      const left = Math.round((x * canvas.width) / 1200),
        top = Math.round((y * canvas.height) / 900)
      const data = canvas.getContext('2d').getImageData(left - 5, top - 5, 11, 11).data
      return data.filter((c, i) => i % 4 !== 3 && c < 240).length
    },
    { x, y },
  )
}
test('brush direction follows the paper and is remembered per tip and medium', async ({ page }) => {
  const { click } = await setup(page)
  await page.keyboard.press('w')
  const direction = page.getByRole('slider', { name: '붓 방향' })
  await expect(direction).toBeHidden()
  await choice(page, '납작붓')
  await expect(direction).toHaveValue('127')
  await value(page, '붓 크기', 140)
  await value(page, '붓 방향', 0)
  await click(300, 450)
  await expect.poll(() => coverage(page, 332, 450)).toBeGreaterThan(20)
  expect(await coverage(page, 300, 482)).toBe(0)
  await value(page, '붓 방향', 90)
  await click(600, 450)
  await expect.poll(() => coverage(page, 600, 482)).toBeGreaterThan(20)
  expect(await coverage(page, 632, 450)).toBe(0)
  expect(await coverage(page, 300, 482)).toBe(0)
  await choice(page, '마른붓')
  await direction.press('Home')
  await choice(page, '납작붓')
  await expect(direction).toHaveValue('90')
  await medium(page, '아크릴화')
  await expect(direction).toHaveValue('127')
  await medium(page, '수채화')
  await expect(direction).toHaveValue('90')
  await choice(page, '마른붓')
  await expect(direction).toHaveValue('0')
  await choice(page, '캔버스 회전')
  await value(page, '화면 회전', 90)
  await page.locator('#art').hover()
  const cursor = await page.locator('#pen-cursor').evaluate((el) => {
    const style = getComputedStyle(el, '::before')
    return {
      vertical: new DOMMatrix(style.transform).b,
      aspect: parseFloat(style.height) / parseFloat(style.width),
    }
  })
  expect(cursor.vertical).toBeCloseTo(1)
  expect(cursor.aspect).toBeCloseTo(0.42)
})

test('following the stroke turns the brush cursor and keeps separate angles for each tip', async ({
  page,
}) => {
  const { xy } = await setup(page)
  await page.keyboard.press('w')
  const follow = page.getByRole('button', { name: '획 방향 따라가기', exact: true })
  await expect(follow).toHaveCount(0)
  await choice(page, '납작붓')
  await value(page, '붓 크기', 140)
  await value(page, '붓 방향', 45)
  await follow.click()
  const angle = page.getByRole('slider', { name: '상대 각도' })
  await expect(angle).toHaveValue('0')
  const vertical = () =>
    page
      .locator('#pen-cursor')
      .evaluate((el) => new DOMMatrix(getComputedStyle(el, '::before').transform).b)
  await page.mouse.move(...xy(300, 250))
  await page.mouse.down()
  await page.mouse.move(...xy(700, 250))
  expect(await vertical()).toBeCloseTo(0)
  await page.mouse.move(...xy(700, 650))
  expect(await vertical()).toBeCloseTo(1)
  await page.mouse.up()
  expect(await vertical()).toBeCloseTo(0)
  await expect.poll(() => coverage(page, 700, 500)).toBeGreaterThan(20)
  expect(await coverage(page, 732, 500)).toBe(0)
  await value(page, '상대 각도', 90)
  await choice(page, '마른붓')
  await expect(follow).toHaveAttribute('aria-pressed', 'false')
  await choice(page, '납작붓')
  await expect(angle).toHaveValue('90')
  await medium(page, '아크릴화')
  await expect(follow).toHaveAttribute('aria-pressed', 'false')
  await medium(page, '수채화')
  await expect(angle).toHaveValue('90')
  await choice(page, '각도 고정')
  await expect(page.getByRole('slider', { name: '붓 방향' })).toHaveValue('45')
  expect(await coverage(page, 732, 500)).toBe(0)
})

test('oil goes above a pen layer and its clipping chain, then reuses the new layer', async ({
  page,
}) => {
  const { drag } = await setup(page)
  await page.keyboard.press('p')
  await drag(250, 400, 850, 400)
  await page.keyboard.press('l')
  const panel = page.locator('#panel')
  await panel.getByTitle('새 레이어', { exact: true }).click()
  await panel.getByTitle('아래 레이어 영역에만 그리기').click()
  await panel.locator('.layerRow .grow').getByText('레이어 1', { exact: true }).click()
  await page.keyboard.press('Escape')
  const original = (await savedProject(page)).layers
  expect(original[1].clip).toBe(true)
  await page.keyboard.press('w')
  await medium(page, '유화')
  await drag(300, 400, 600, 400)
  const first = (await savedProject(page)).layers
  expect(first).toHaveLength(3)
  expect(first.slice(0, 2)).toEqual(original)
  expect(first[2].items[0].wash).toBe(true)
  await drag(300, 540, 600, 540)
  const second = (await savedProject(page)).layers
  expect(second.map((l) => l.id)).toEqual(first.map((l) => l.id))
  expect(second[2].items).not.toEqual(first[2].items)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  expect((await savedProject(page)).layers).toEqual(original)
})

test('studio media share paint, preserve oil lighting through history and restore relief from disk', async ({
  page,
}) => {
  const { drag } = await setup(page, '', true)
  await page.keyboard.press('w')
  await medium(page, '유화')
  await choice(page, '납작붓')
  await drag(120, 110, 780, 110)
  const original = await savedProject(page)
  const items = original.layers[0].items
  expect(items.some((i) => i.relief)).toBe(true)
  await value(page, '광원 각도', 105)
  const lit = await savedProject(page)
  expect(lit.layers[0].items[0].light).toBe(105)
  expect(lit.layers[0].items.map((i) => i.raster)).not.toEqual(items.map((i) => i.raster))
  await page.keyboard.press('Control+z')
  expect((await savedProject(page)).layers[0].items).toEqual(items)
  await openProjectFile(page, lit.data)
  await page.keyboard.press('w')
  await medium(page, '유화')
  await value(page, '광원 각도', 315)
  expect((await savedProject(page)).layers[0].items.map((i) => i.raster)).toEqual(
    items.map((i) => i.raster),
  )
  for (const [i, name] of [
    '동양화',
    '파스텔·목탄',
    '아크릴화',
    '과슈',
    '판화',
    '스프레이',
    '모자이크',
    '수채화',
  ].entries()) {
    await medium(page, name)
    const y = 200 + i * 85
    await drag(210, y, 700, y)
    await expect.poll(() => coverage(page, 450, y), { message: name }).toBeGreaterThan(4)
  }
  const combined = await savedProject(page)
  expect(combined.layers).toHaveLength(1)
  expect(combined.layers[0].items.some((i) => i.relief)).toBe(true)
})
test('studio clips to the first enclosed sketch cell and locks the brush to the nearest guide', async ({
  page,
}) => {
  const { drag } = await setup(page)
  await page.keyboard.press('b')
  await page.getByRole('button', { name: '직선', exact: true }).click()
  for (const path of [
    [300, 220, 720, 220],
    [720, 220, 720, 660],
    [720, 660, 300, 660],
    [300, 660, 300, 220],
  ])
    await drag(...path)
  await page.keyboard.press('w')
  await expect(page.locator('[data-divider]')).toHaveCount(4)
  await medium(page, '아크릴화')
  await choice(page, '영역 안')
  await drag(410, 440, 980, 440)
  await expect.poll(() => coverage(page, 550, 440)).toBeGreaterThan(20)
  expect(await coverage(page, 860, 440)).toBe(0)
  await choice(page, '선 따라')
  await drag(340, 230, 650, 340)
  await expect.poll(() => coverage(page, 570, 220)).toBeGreaterThan(20)
  expect(await coverage(page, 570, 310)).toBe(0)
  const { layers } = await savedProject(page)
  expect(layers[0].dividers).toHaveLength(4)
  await page.keyboard.press('3')
  await expect(page.locator('[data-divider]')).toHaveCount(0)
  await expect(page.locator('.studio-guide .segment button.active')).toHaveText('자유')
})
test('studio paints the connected background up to a guide joined to the paper edge', async ({
  page,
}) => {
  const { drag } = await setup(page)
  const { data } = await savedProject(page)
  const dividers = ['M300 250H600V650H300Z', 'M800 0V895']
  data.records[data.index].frame.layers[0].dividers = dividers
  await openProjectFile(page, data)
  await page.keyboard.press('w')
  await medium(page, '아크릴화')
  await choice(page, '영역 안')
  await expect(page.locator('[data-studio-joins]')).toHaveAttribute('d', 'M800 895L800 900')
  await drag(120, 450, 1050, 450)
  await expect.poll(() => coverage(page, 700, 450)).toBeGreaterThan(20)
  expect(await coverage(page, 210, 450)).toBeGreaterThan(20)
  expect(await coverage(page, 450, 450)).toBe(0)
  expect(await coverage(page, 960, 450)).toBe(0)
  expect((await savedProject(page)).layers[0].dividers).toEqual(dividers)
})

test('boundary protection controls the fade outside the same cell on subsequent strokes', async ({
  page,
}) => {
  const { drag } = await setup(page)
  const { data } = await savedProject(page)
  data.records[data.index].frame.layers[0].dividers = ['M600 0V900']
  await openProjectFile(page, data)
  await page.keyboard.press('w')
  await medium(page, '아크릴화')
  const guard = page.getByRole('slider', { name: '경계 지킴' })
  await expect(guard).toBeHidden()
  await choice(page, '영역 안')
  await expect(guard).toHaveValue('100')
  const red = (x, y) =>
    page
      .locator('#art')
      .evaluate(
        (c, [x, y]) =>
          c.getContext('2d').getImageData((x * c.width) / 1200, (y * c.height) / 900, 1, 1).data[0],
        [x, y],
      )
  for (const [n, y] of [
    [100, 300],
    [50, 400],
    [0, 500],
    [100, 600],
  ]) {
    await value(page, '경계 지킴', n)
    await drag(430, y, 760, y)
    await expect.poll(() => red(590, y)).toBeLessThan(100)
    expect(await red(620, y)).toBe(255)
    if (n === 100) expect(await red(603, y)).toBe(255)
    else {
      expect(await red(603, y)).toBeLessThan(230)
      expect(await red(603, y)).toBeLessThan(await red(609, y))
      if (n === 50) expect(await red(609, y)).toBe(255)
      else expect(await red(609, y)).toBeLessThan(255)
    }
  }
  await expect(page.getByRole('slider', { name: '틈새 허용치' })).toHaveValue('8')
})

test('studio shows temporary joins and lets the painter reopen a gap without editing the sketch', async ({
  page,
}) => {
  const { drag } = await setup(page, '', true)
  await page.keyboard.press('b')
  await page.getByRole('button', { name: '직선', exact: true }).click()
  await page.getByLabel('끝점 자동 맞춤').uncheck()
  for (const path of [
    [300, 220, 720, 220],
    [720, 220, 720, 660],
    [720, 660, 300, 660],
    [300, 660, 300, 220],
    [510, 220, 510, 654],
  ])
    await drag(...path)
  const sketch = (await savedProject(page)).layers[0].dividers
  await page.keyboard.press('w')
  await medium(page, '아크릴화')
  await choice(page, '영역 안')
  const joins = page.locator('[data-studio-joins]')
  // A vertical SVG segment has a zero-width bounding box even when stroked.
  await expect(joins).toHaveAttribute('d', /^M510 654L510 660$/)
  await expect(page.getByRole('slider', { name: '틈새 허용치' })).toHaveValue('8')
  await drag(380, 380, 650, 380)
  await expect.poll(() => coverage(page, 430, 380)).toBeGreaterThan(20)
  expect(await coverage(page, 600, 380)).toBe(0)
  await value(page, '틈새 허용치', 0)
  await expect(joins).toHaveCount(0)
  await drag(380, 520, 650, 520)
  await expect.poll(() => coverage(page, 600, 520)).toBeGreaterThan(20)
  await value(page, '틈새 허용치', 10)
  await expect(joins).toBeAttached()
  await choice(page, '자유')
  await expect(joins).toHaveCount(0)
  expect((await savedProject(page)).layers[0].dividers).toEqual(sketch)
})

test('masking tape protects a strip and rotating the view maps back to document coordinates', async ({
  page,
}) => {
  const { drag } = await setup(page)
  await page.keyboard.press('w')
  await choice(page, '마스킹 테이프')
  await drag(600, 120, 600, 800)
  await expect(page.locator('#studio-tape')).toBeVisible()
  await medium(page, '유화')
  await drag(360, 460, 840, 460)
  await expect.poll(() => coverage(page, 410, 460)).toBeGreaterThan(20)
  expect(await coverage(page, 600, 460)).toBe(0)
  await choice(page, '테이프 모두 떼기')
  await expect(page.locator('#studio-tape')).toBeHidden()
  await choice(page, '캔버스 회전')
  await value(page, '화면 회전', 90)
  await expect(page.locator('#paper')).toHaveCSS('rotate', '90deg')
  const b = await page.locator('#art').boundingBox()
  await page.mouse.click(b.x + b.width * 0.25, b.y + b.height * 0.25)
  await expect.poll(() => coverage(page, 300, 675)).toBeGreaterThan(20)
  await page.keyboard.press('v')
  await expect(page.locator('#paper')).toHaveCSS('rotate', 'none')
  expect(await coverage(page, 300, 675)).toBeGreaterThan(20)
})
