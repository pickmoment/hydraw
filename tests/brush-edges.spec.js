import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { setup, save } from './canvas-helpers.js'

const rect = '<rect x="200" y="200" width="800" height="500" fill="#f3d2b1"/>'
const button = (page, name) =>
  page.locator('#properties').getByRole('button', { name, exact: true }).click()
async function adjust(page, name, v) {
  const field = page.getByLabel(name + ' 값', { exact: true })
  const edges = page.locator('.fill-edges:not([open])').filter({ has: field })
  if (await edges.count()) await edges.locator('summary').click()
  await field.fill(String(v))
  await field.press('Enter')
}
async function reload(page) {
  await page.waitForSelector('#status[title*=저장됨]')
  await page.reload()
  await page.locator('#art').waitFor()
}
async function samples(page, points, svg = false) {
  let xml
  if (svg) {
    await page.locator('[data-action="panel:export"]').click()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-action=svg]').click(),
    ])
    xml = await readFile(await download.path(), 'utf8')
  }
  return page.locator('#art').evaluate(
    async (canvas, { points, xml }) => {
      if (xml) {
        const image = new Image()
        image.src = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(xml)
        await image.decode()
        canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        canvas.getContext('2d').drawImage(image, 0, 0)
      } else await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return points.map(([x, y]) =>
        Array.from(
          canvas
            .getContext('2d')
            .getImageData((x * canvas.width) / 1200, (y * canvas.height) / 900, 1, 1).data,
        ).slice(0, 3),
      )
    },
    { points, xml },
  )
}

test('partial erase has independent fade and remaining opacity in preview, history and SVG', async ({
  page,
}) => {
  const { click } = await setup(
    page,
    '<g transform="scale(2)"><rect width="500" height="380" fill="#000"/></g>',
    true,
  )
  await page.keyboard.press('e')
  await button(page, '도형 지우기')
  await expect(page.getByLabel('경계 범위 값')).toHaveCount(0)
  await button(page, '부분 지우기')
  await adjust(page, '굵기', 80)
  await adjust(page, '경계 범위', 20)
  await adjust(page, '최종 불투명도', 30)
  const points = [0, 15, 25, 30, 35, 44].map((dx) => [500 + dx, 450])
  const check = async (expected, svg = false) => {
    const actual = await samples(page, points, svg)
    for (const [j, [red]] of actual.entries())
      expect(Math.abs(red - expected[j]), JSON.stringify(actual)).toBeLessThan(20)
  }
  const once = [179, 179, 134, 89, 45, 0]
  const b = await page.locator('#art').boundingBox()
  await page.mouse.move(b.x + (b.width * 500) / 1200, b.y + b.height / 2)
  await page.mouse.down()
  await check(once)
  await page.mouse.up()
  await check(once)
  await click(500, 450)
  await check([232, 232, 197, 147, 81, 0])
  await page.keyboard.press('Control+z')
  await reload(page)
  await check(once)
  const [item] = await save(page)
  expect(item.cutEdges).toEqual([{ fade: 10, remaining: 0.3 }])
  await check(once, true)
})

test('eraser controls clamp to brush radius and a saved cut can be adjusted on its own', async ({
  page,
}) => {
  const { click } = await setup(page, '<rect width="1000" height="700" fill="black"/>')
  await page.keyboard.press('e')
  await adjust(page, '경계 범위', 20)
  await adjust(page, '굵기', 30)
  await expect(page.getByLabel('경계 범위 값')).toHaveValue('15')
  await adjust(page, '경계 범위', 0)
  await click(400, 450)
  await adjust(page, '최종 불투명도', 100)
  await click(500, 450)
  await adjust(page, '최종 불투명도', 50)
  await click(550, 450)
  const points = [
    [400, 450],
    [500, 450],
    [550, 450],
  ]
  const reds = async () => (await samples(page, points)).map((rgb) => rgb[0])
  expect(await reds()).toEqual([255, 0, expect.closeTo(128, -1)])
  await page.keyboard.press('v')
  await click(550, 450)
  await page.locator('#dock .tool.active').click()
  await page.getByRole('button', { name: '지운 영역 편집', exact: true }).click()
  await page.getByLabel('지우개 획 선택').selectOption('0')
  await adjust(page, '최종 불투명도', 40)
  await adjust(page, '경계 범위', 5)
  expect(await reds()).toEqual([expect.closeTo(153, -1), 0, expect.closeTo(128, -1)])
  expect((await save(page))[0].cutEdges).toEqual([
    { fade: 5, remaining: 0.4 },
    { fade: 0, remaining: 0.5 },
  ])
})

test('deleting a cut restores only that pass and exits editing after the last one', async ({ page }) => {
  const { click } = await setup(page, '<rect width="1000" height="700" fill="black"/>', true)
  const original = (await save(page))[0]
  await page.keyboard.press('e')
  await adjust(page, '굵기', 80)
  await click(400, 450)
  await adjust(page, '경계 범위', 8)
  await adjust(page, '최종 불투명도', 50)
  await click(450, 450)
  const before = (await save(page))[0]
  const pixels = async () =>
    (
      await samples(page, [
        [400, 450],
        [425, 450],
        [450, 450],
      ])
    ).map((rgb) => rgb[0])
  expect(await pixels()).toEqual([255, 255, expect.closeTo(128, -1)])
  await page.keyboard.press('v')
  await click(600, 450)
  await page.locator('#dock .tool.active').click()
  const panel = page.locator('#panel')
  await panel.getByRole('button', { name: '지운 영역 편집', exact: true }).click()
  const passes = panel.getByLabel('지우개 획 선택')
  const remove = panel.getByRole('button', { name: '지운 영역 삭제', exact: true })
  await passes.selectOption('0')
  await remove.click()
  await expect(passes.locator('option')).toHaveCount(1)
  await expect(panel.getByLabel('경계 범위 값')).toHaveValue('8')
  await expect(panel.getByLabel('최종 불투명도 값')).toHaveValue('50')
  expect(await pixels()).toEqual([0, expect.closeTo(128, -1), expect.closeTo(128, -1)])
  const remaining = { ...original, cuts: [before.cuts[1]], cutEdges: [before.cutEdges[1]] }
  expect((await save(page))[0]).toEqual(remaining)
  await remove.click()
  await expect(passes).toHaveCount(0)
  await expect(panel.getByRole('button', { name: '이동', exact: true })).toHaveClass(/active/)
  expect(await pixels()).toEqual([0, 0, 0])
  expect((await save(page))[0]).toEqual(original)
  await page.keyboard.press('Control+z')
  expect((await save(page))[0]).toEqual(remaining)
  await page.keyboard.press('Control+z')
  expect((await save(page))[0]).toEqual(before)
  await page.keyboard.press('Control+y')
  await reload(page)
  expect((await save(page))[0]).toEqual(remaining)
})

test('node editing softens the selected path without changing any nodes', async ({ page }) => {
  const { click } = await setup(page, '<rect x="200" y="200" width="800" height="500" fill="black"/>')
  const original = (await save(page))[0]
  await page.keyboard.press('v')
  await click(500, 400)
  await page.locator('#dock .tool.active').click()
  const panel = page.locator('#panel')
  await panel.getByRole('button', { name: '노드 편집', exact: true }).click()
  await adjust(page, '경계 범위', 40)
  await adjust(page, '최종 불투명도', 40)
  await expect(page.locator('[data-handle=node]')).toHaveCount(4)
  const points = [195, 205, 220, 235, 245].map((x) => [x, 400])
  const expected = [255, 134, 76, 19, 0]
  const check = async (svg = false) => {
    const actual = await samples(page, points, svg)
    for (const [j, [red]] of actual.entries())
      expect(Math.abs(red - expected[j]), JSON.stringify(actual)).toBeLessThan(12)
  }
  await check()
  expect((await save(page))[0]).toEqual({ ...original, fade: 40, edgeAlpha: 0.4 })
  await page.keyboard.press('Control+z')
  expect((await samples(page, points))[1][0]).toBeGreaterThan(200)
  await page.keyboard.press('Control+y')
  await reload(page)
  await check()
  await check(true)
})

test('node edge fade supports an open stroke with no fill in canvas and SVG', async ({ page }) => {
  const { click } = await setup(
    page,
    '<path d="M200 450H900" stroke="black" stroke-width="80" fill="none"/>',
  )
  await page.keyboard.press('v')
  await click(500, 450)
  await page.locator('#dock .tool.active').click()
  await page.locator('#panel').getByRole('button', { name: '노드 편집', exact: true }).click()
  await adjust(page, '경계 범위', 20)
  await adjust(page, '최종 불투명도', 40)
  await page.locator('#panel').getByTitle('닫기').click()
  const points = [405, 420, 450, 480, 495].map((y) => [500, y])
  for (const svg of [false, true]) {
    const actual = await samples(page, points, svg)
    for (const [j, expected] of [255, 76, 0, 76, 255].entries())
      expect(Math.abs(actual[j][0] - expected), JSON.stringify(actual)).toBeLessThan(15)
  }
})

test('mobile overpainting combines opacity and gradient alpha on an empty face', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { click, drag } = await setup(
    page,
    '<rect x="200" y="200" width="800" height="500" fill="none" stroke="#000" stroke-width="5"/>',
  )
  const panel = page.locator('#panel')
  const open = () => page.locator('#dock .active').click()
  await page.locator('#dock [data-action="tool:fill"]').click()
  await open()
  await panel.getByRole('button', { name: '덧칠하기' }).click()
  await adjust(page, '덧칠 농도', 50)
  await panel.getByTitle('닫기').click()
  await click(400, 450)
  const points = [
    [320, 450],
    [880, 450],
  ]
  const once = await samples(page, points)
  expect(Math.abs(once[0][0] - 148)).toBeLessThan(2)
  await open()
  await panel.getByRole('button', { name: '선형', exact: true }).click()
  await adjust(page, '끝 불투명도', 0)
  await panel.getByTitle('닫기').click()
  await drag(400, 450, 800, 450)
  const twice = await samples(page, points)
  expect(Math.abs(twice[0][0] - 95)).toBeLessThan(2)
  expect(twice[1]).toEqual(once[1])
  const [outline, face] = await save(page)
  expect(outline.stroke).toBeTruthy()
  expect(face.underpaint).toHaveLength(1)
  expect(face.underpaint[0].coatOpacity).toBe(0.5)
  expect(face.gradient.endAlpha).toBe(0)
})

test('overpainting builds up one coat per click, supports live opacity, undo, reload and replacement', async ({
  page,
}, info) => {
  const { click, color } = await setup(page, rect, true)
  await page.keyboard.press('f')
  await color(1)
  await expect(page.getByLabel('덧칠 농도 값')).toHaveCount(0)
  await button(page, '덧칠하기')
  await expect(page.getByLabel('덧칠 농도 값')).toHaveValue('40')
  const point = [[420, 430]]
  const green = async () => (await samples(page, point))[0][1]
  await click(420, 430)
  expect(Math.abs((await green()) - 184)).toBeLessThan(2)
  await adjust(page, '덧칠 농도', 50)
  expect(Math.abs((await green()) - 178)).toBeLessThan(2)
  await click(420, 430)
  const twice = await green()
  expect(Math.abs(twice - 162)).toBeLessThan(2)
  await page.screenshot({ path: info.outputPath('overpaint.png') })
  await page.keyboard.press('Control+z')
  expect(Math.abs((await green()) - 178)).toBeLessThan(2)
  await page.keyboard.press('Control+y')
  await reload(page)
  expect(await green()).toBe(twice)
  const [saved] = await save(page)
  expect(saved.underpaint).toEqual([{ fill: '#f3d2b1' }, { fill: '#ff929d', coatOpacity: 0.5 }])
  const [svg] = await samples(page, point, true)
  expect(Math.abs(svg[1] - twice)).toBeLessThan(2)
  await page.keyboard.press('f')
  await color(1)
  await click(420, 430)
  expect(await green()).toBe(146)
  const [replaced] = await save(page)
  expect(replaced.underpaint).toBeUndefined()
  expect(replaced.coatOpacity).toBeUndefined()
})

test('overpainting a divided face preserves touch strokes, gradient stops and medium beneath it', async ({
  page,
}) => {
  const { drag, click, color } = await setup(page, rect)
  await page.keyboard.press('b')
  await button(page, '밑그림 선')
  await drag(600, 150, 600, 750)
  await page.keyboard.press('f')
  await color(1)
  await button(page, '선형')
  await button(page, '수채화')
  await adjust(page, '끝 불투명도', 20)
  await drag(260, 450, 550, 450)
  await page.keyboard.press('r')
  await adjust(page, '강도', 70)
  await drag(260, 450, 550, 450)
  const points = [
    [300, 450],
    [490, 450],
    [800, 450],
  ]
  const before = await samples(page, points)
  await page.keyboard.press('f')
  await button(page, '단색')
  await button(page, '기본')
  await button(page, '덧칠하기')
  await adjust(page, '덧칠 농도', 50)
  await color(0)
  await click(370, 450)
  const after = await samples(page, points)
  const [saved] = await save(page)
  expect(saved.patches).toHaveLength(1)
  const [base] = saved.patches[0].underpaint
  expect(base).toMatchObject({ medium: 'watercolor', gradient: { endAlpha: 0.2 } })
  expect(base.touches).toHaveLength(1)
  for (const j of [0, 1]) expect(Math.abs(after[j][0] - (before[j][0] + 41) / 2)).toBeLessThan(2)
  expect(after[2]).toEqual(before[2])
  await reload(page)
  expect(await samples(page, points)).toEqual(after)
})

test('expanded gradient has the same opacity inside and outside the outline in SVG and canvas', async ({
  page,
}) => {
  const { drag, color } = await setup(page, rect)
  await page.keyboard.press('f')
  await color(1)
  await button(page, '선형')
  await adjust(page, '시작 불투명도', 50)
  await adjust(page, '끝 불투명도', 50)
  await adjust(page, '경계 확장', 16)
  await drag(400, 450, 800, 450)
  const points = [
    [190, 430],
    [210, 430],
    [230, 430],
  ]
  for (const svg of [false, true]) {
    const pixels = await samples(page, points, svg)
    for (const pixel of pixels) expect(Math.abs(pixel[1] - 200)).toBeLessThan(3)
  }
})

test('direction brush leaves unpainted space, ink and plain color alone', async ({ page }) => {
  const { drag } = await setup(page, rect)
  await page.keyboard.press('p')
  await drag(300, 120, 750, 120)
  await page.keyboard.press('r')
  await drag(400, 120, 490, 350)
  await drag(75, 100, 350, 400)
  await drag(350, 400, 750, 400)
  await expect(page.locator('#toast')).toContainText('채색 재료')
  expect((await save(page)).every((i) => !i.touches)).toBe(true)
})

test('touch size changes the cursor, preview and width of each new stroke', async ({ page }, info) => {
  const { drag, click } = await setup(page, rect, true)
  await page.keyboard.press('f')
  await button(page, '유화')
  await click(470, 420)
  await page.keyboard.press('r')
  const preview = () => page.locator('.touch-preview canvas').evaluate((c) => c.toDataURL())
  const cursor = page.locator('#pen-cursor.brush')
  const label = cursor.locator('.pen-cursor-label')
  const diameter = () => cursor.evaluate((el) => parseFloat(getComputedStyle(el, '::before').width))
  await page.locator('#art').hover()
  await expect(label.locator('strong')).toHaveText('붓결')
  await expect(label.locator('small')).toHaveText('84 px · 강도 50%')
  await page.screenshot({ path: info.outputPath('brush-cursor.png') })
  const strength = page.getByRole('slider', { name: '강도', exact: true })
  await strength.press('ArrowRight')
  await expect(label.locator('small')).toHaveText('84 px · 강도 51%')
  await strength.press('ArrowLeft')
  const initial = await preview()
  await adjust(page, '크기', 24)
  expect(await preview()).not.toBe(initial)
  await expect(page.locator('#tool-summary')).toContainText('24 px')
  const box = await page.locator('#art').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  expect(await diameter()).toBeCloseTo((24 * box.width) / 1200, 0)
  await expect(label.locator('small')).toHaveText('24 px · 강도 50%')
  const points = Array.from({ length: 48 }, (_, i) => [380 + i * 3, 480])
  const before = await samples(page, points)
  await page.mouse.move(box.x + (box.width * 280) / 1200, box.y + box.height / 2)
  await page.mouse.down()
  await expect(label).toBeHidden()
  await expect(cursor.locator('.pen-cursor-pointer')).toBeVisible()
  expect(await diameter()).toBeCloseTo((24 * box.width) / 1200, 0)
  await page.mouse.move(box.x + (box.width * 820) / 1200, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(label).toBeVisible()
  expect(await samples(page, points)).toEqual(before)
  await adjust(page, '크기', 160)
  await drag(280, 450, 820, 450)
  expect(await samples(page, points)).not.toEqual(before)
  const [saved] = await save(page)
  expect(saved.touches.map((t) => t.width)).toEqual([24, 160])
  expect(saved.touches.map((t) => t.strength)).toEqual([0.5, 0.5])
  await page.keyboard.press('Control+z')
  expect(await samples(page, points)).toEqual(before)
})

test('signed offset and feather preserve fill geometry', async ({ page }) => {
  const { click, color } = await setup(page, rect)
  await page.keyboard.press('f')
  await color(1)
  await click(500, 400)
  const points = [180, 195, 205, 215, 240].map((x) => [x, 400])
  const white = [255, 255, 255],
    pink = [255, 146, 157]
  await adjust(page, '경계 확장', -10)
  expect(await samples(page, points)).toEqual([white, white, white, pink, pink])
  await adjust(page, '경계 확장', 10)
  expect(await samples(page, points)).toEqual([white, pink, pink, pink, pink])
  await adjust(page, '경계 범위', 24)
  const pixels = await samples(page, points)
  expect(pixels[0]).toEqual(white)
  expect(pixels[1][1]).toBeLessThan(255)
  expect(pixels[1][1]).toBeGreaterThan(pixels[2][1])
  expect(pixels[2][1]).toBeGreaterThan(146)
  expect(pixels[4]).toEqual(pink)
  await button(page, '채색 편집 완료')
  await click(520, 420)
  expect(await save(page)).toMatchObject([{ offset: 10, fade: 24 }])
  await reload(page)
  expect(await samples(page, points)).toEqual(pixels)
  const svg = await samples(page, points, true)
  for (let j = 0; j < points.length; j++) expect(Math.abs(pixels[j][1] - svg[j][1])).toBeLessThan(10)
})

test('brush follows drag direction without shifting average color or crossing a hidden boundary', async ({
  page,
}, info) => {
  const { drag, click, color } = await setup(page, rect, true)
  await page.keyboard.press('f')
  await color(3)
  await button(page, '유화')
  await click(400, 450)
  await page.keyboard.press('b')
  await button(page, '밑그림 선')
  await button(page, '직선')
  await drag(600, 150, 600, 750)
  await page.keyboard.press('3')
  await page.keyboard.press('r')
  await expect(page.locator('#properties input[type=range]')).toHaveCount(2)
  await expect(page.getByLabel('크기 값', { exact: true })).toHaveValue('84')
  const sample = page.locator('.touch-preview canvas')
  const initial = await sample.evaluate((c) => c.toDataURL())
  await adjust(page, '강도', 100)
  expect(await sample.evaluate((c) => c.toDataURL())).not.toBe(initial)
  const grid = Array.from({ length: 260 * 24 }, (_, i) => [306 + (i % 260), 438 + Math.floor(i / 260)])
  const stats = (pixels) => {
    let dx = 0,
      dy = 0
    const avg = [0, 0, 0]
    for (const [i, p] of pixels.entries()) {
      for (let k = 0; k < 3; k++) avg[k] += p[k] / pixels.length
      if (i % 260) dx += Math.abs(p[1] - pixels[i - 1][1])
      if (i >= 260) dy += Math.abs(p[1] - pixels[i - 260][1])
    }
    return { dx, dy, avg }
  }
  const outside = [
    [630, 450],
    [680, 450],
    [350, 550],
  ]
  const untouched = await samples(page, outside)
  const original = await samples(page, grid)
  const before = stats(original)
  await drag(250, 450, 720, 450)
  const brushed = await samples(page, grid)
  const after = stats(brushed)
  await page.screenshot({ path: info.outputPath('direction.png') })
  expect(after.dx).toBeLessThan(before.dx * 0.6)
  expect(after.dx).toBeLessThan(after.dy)
  for (let k = 0; k < 3; k++) expect(Math.abs(before.avg[k] - after.avg[k])).toBeLessThan(1.5)
  expect(await samples(page, outside)).toEqual(untouched)
  await page.keyboard.press('Control+z')
  expect(await samples(page, grid)).toEqual(original)
  await page.keyboard.press('Control+y')
  const [saved] = await save(page)
  expect(saved.touches).toHaveLength(1)
  expect(saved.touches[0].clip).toBeTruthy()
  expect(saved.touches[0].strength).toBe(1)
  await reload(page)
  expect(await samples(page, grid)).toEqual(brushed)
  const svg = stats(await samples(page, grid, true))
  expect(svg.dx).toBeLessThan(svg.dy)
  for (let k = 0; k < 3; k++) expect(Math.abs(after.avg[k] - svg.avg[k])).toBeLessThan(1.5)
})

test('touch edits a gradient patch, preserving transparent stops and edge settings', async ({
  page,
}) => {
  const { drag, color } = await setup(page, rect)
  await page.keyboard.press('b')
  await button(page, '밑그림 선')
  await drag(600, 150, 600, 750)
  await page.keyboard.press('f')
  await button(page, '선형')
  await color(1)
  await adjust(page, '끝 불투명도', 0)
  await button(page, '색연필')
  await adjust(page, '경계 범위', 12)
  await adjust(page, '경계 확장', -3)
  await drag(300, 450, 500, 450)
  await page.keyboard.press('r')
  await adjust(page, '강도', 100)
  await color(3)
  const points = [
    [320, 450],
    [550, 450],
    [750, 450],
  ]
  const before = await samples(page, points)
  await drag(290, 450, 800, 450)
  const after = await samples(page, points)
  expect(after[0]).not.toEqual(before[0])
  expect(after.slice(1)).toEqual(before.slice(1))
  const [saved] = await save(page)
  expect(saved.touches).toBeUndefined()
  expect(saved.patches[0]).toMatchObject({ offset: -3, fade: 12, gradient: { endAlpha: 0 } })
  expect(saved.patches[0].touches).toHaveLength(1)
  await reload(page)
  expect(await samples(page, points)).toEqual(after)
})
