import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { openProjectFile, save, savedProject, setup } from './canvas-helpers.js'

const tool = (page) => page.locator('#dock [data-action="tool:wash"]')
const choose = (page, name) =>
  page.locator('#properties').getByRole('button', { name, exact: true }).click()

// Average across the bristles. Individual pixels can be bare paper, even in the middle of a stroke.
async function blue(page, url) {
  return page.locator('#art').evaluate(async (art, source) => {
    let image = art
    if (source) {
      image = new Image()
      image.src = source
      await image.decode()
    }
    const canvas = document.createElement('canvas')
    canvas.width = 120
    canvas.height = 12
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, -540, -444, 1200, 900)
    const pixels = ctx.getImageData(0, 0, 120, 12).data
    let total = 0
    for (let i = 0; i < pixels.length; i += 4) total += pixels[i + 2] - pixels[i]
    return Math.round((4 * total) / pixels.length)
  }, url)
}

test('a tapered studio stroke commits once and its tile differences survive autosave and import', async ({
  page,
}) => {
  const { drag } = await setup(page)
  await page.keyboard.press('w')
  await drag(410, 450, 750, 450)
  const first = await savedProject(page)
  await page.locator('.studio-feel summary').click()
  for (const label of ['시작 가늘기 값', '끝 가늘기 값', '붓 크기 값']) {
    const input = page.getByLabel(label, { exact: true })
    await input.fill(label === '붓 크기 값' ? '15' : '100')
    await input.press('Enter')
  }
  await drag(440, 490, 512, 490)
  const second = await savedProject(page)
  expect(second.data.index).toBe(first.data.index + 1)
  const changed = second.data.records.at(-1).items
  expect(changed.some(([, item]) => item.raster?.xor)).toBe(true)
  await page.waitForSelector('#status[title*=저장됨]')
  await page.reload()
  await page.locator('#art').waitFor()
  expect((await savedProject(page)).layers).toEqual(second.layers)
  await page.keyboard.press('Control+z')
  expect((await savedProject(page)).layers).toEqual(first.layers)
  await page.keyboard.press('Control+y')
  expect((await savedProject(page)).layers).toEqual(second.layers)
  await openProjectFile(page, second.data)
  expect((await savedProject(page)).layers).toEqual(second.layers)
})

test('watercolor strokes survive undo, project import and PNG/SVG export alongside vectors', async ({
  page,
}) => {
  const { drag } = await setup(page)
  await page.keyboard.press('p')
  await drag(800, 300, 800, 600)
  const [vector] = await save(page)
  await page.keyboard.press('w')
  await expect(tool(page)).toHaveAttribute('aria-pressed', 'true')
  await choose(page, '파랑')
  await drag(360, 450, 900, 450)
  await expect.poll(() => blue(page)).toBeGreaterThan(10)
  const painted = await blue(page)
  await choose(page, '휴지')
  await page.locator('#art').hover()
  await expect(page.locator('#pen-cursor .pen-cursor-label strong')).toHaveText('휴지')
  await drag(480, 450, 720, 450)
  await expect.poll(() => blue(page)).toBeLessThan(painted)
  const lifted = await blue(page)
  await page.keyboard.press('Control+z')
  await expect.poll(() => blue(page)).toEqual(painted)
  await page.keyboard.press('Control+y')
  await expect.poll(() => blue(page)).toEqual(lifted)
  await page.keyboard.press('Control+z')
  const { layers, data } = await savedProject(page)
  const linework = layers.findIndex((layer) => layer.items.some((item) => item.id === vector.id))
  const wash = layers.findIndex((layer) => layer.items.some((item) => item.wash))
  expect(linework).toBeGreaterThanOrEqual(0)
  expect(wash).toBe(linework + 1)
  expect(layers[linework].items).toEqual([vector])
  await page.keyboard.press('Control+z')
  await expect.poll(() => blue(page)).toBe(0)
  await openProjectFile(page, data)
  await expect.poll(() => blue(page)).toEqual(painted)

  for (const format of ['png', 'svg']) {
    await page.locator('[data-action="panel:export"]').click()
    if (format === 'png') await page.locator('#scale').selectOption('1')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator(`[data-action="${format}"]`).click(),
    ])
    const bytes = await readFile(await download.path())
    if (format === 'svg') expect(bytes.toString()).toContain(vector.fill)
    const mime = format === 'png' ? 'image/png' : 'image/svg+xml'
    const actual = await blue(page, `data:${mime};base64,${bytes.toString('base64')}`)
    expect(Math.abs(actual - painted)).toBeLessThan(6)
  }
})

test('the mixing palette retains mixed pigment and the eyedropper samples vector colors', async ({
  page,
}) => {
  const { click, drag } = await setup(
    page,
    '<rect x="100" y="100" width="200" height="200" fill="#843118"/>',
  )
  await tool(page).click()
  await page.locator('#studio-media').getByRole('button', { name: '수채화' }).click()
  const panel = page.locator('#properties')
  const color = panel.getByLabel('물감 색', { exact: true })
  const palette = panel.locator('.wash-mixer canvas')
  for (const name of ['노랑', '파랑']) {
    await choose(page, name)
    await palette.scrollIntoViewIfNeeded()
    const box = await palette.boundingBox()
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width * 0.3, y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.7, y, { steps: 12 })
    await page.mouse.up()
  }
  await choose(page, '스포이트')
  await click(200, 200)
  await expect(color).toHaveValue('#843118')
  await palette.click()
  const mixed = await color.inputValue()
  const [red, green, blueChannel] = mixed
    .slice(1)
    .match(/../g)
    .map((hex) => parseInt(hex, 16))
  expect(green).toBeGreaterThan(Math.max(red, blueChannel))
  const auto = panel.getByLabel('물감 자동 보충')
  await auto.uncheck()
  const load = panel.getByRole('slider', { name: '물감량', exact: true })
  const before = Number(await load.inputValue())
  await drag(240, 450, 900, 450)
  await expect.poll(async () => Number(await load.inputValue())).toBeLessThan(before)
  const { layers } = await savedProject(page)
  expect(layers.at(-1).items[0].wash).toBe(true)
  expect(layers.at(-2).items[0].fill).toBe('#843118')
  await choose(page, '말리기')
  await choose(page, '파랑')
  await palette.click()
  await expect(color).toHaveValue(mixed)
})

test('offline water preview leaves no pigment, and a saved sheet can be painted again', async ({
  page,
}) => {
  const { drag } = await setup(page, '', true)
  await page.keyboard.press('w')
  await choose(page, '물붓')
  const box = await page.locator('#art').boundingBox()
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width * 0.35, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.65, y, { steps: 4 })
  await expect.poll(() => blue(page)).toBeGreaterThan(5)
  await page.mouse.up()
  await expect.poll(() => blue(page)).toBe(0)
  expect(await save(page)).toEqual([])
  await choose(page, '파랑')
  await drag(360, 450, 900, 450)
  const { data, layers } = await savedProject(page)
  expect(layers[0].items.length).toBeGreaterThan(1)
  const initial = await blue(page)
  await openProjectFile(page, data)
  await expect.poll(() => blue(page)).toEqual(initial)
  await page.keyboard.press('w')
  await choose(page, '휴지')
  await drag(450, 450, 750, 450)
  await expect.poll(() => blue(page)).toBeLessThan(initial)
  expect((await savedProject(page)).layers).toHaveLength(1)
})

test.describe('touch watercolor', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test('cancelling a stroke discards its preview and the next stroke persists', async ({ page }) => {
    await setup(page)
    await tool(page).tap()
    await page.locator('#studio-media').getByRole('button', { name: '수채화' }).tap()
    const panel = page.locator('#panel')
    await panel.getByRole('button', { name: '납작붓', exact: true }).tap()
    await panel.getByRole('button', { name: '파랑', exact: true }).tap()
    await panel.locator('.panel-close').tap()
    await expect(page.locator('#touch-hud')).toContainText('납작붓')
    const art = await page.locator('#art').boundingBox()
    const point = (fraction) => ({ x: art.x + art.width * fraction, y: art.y + art.height / 2, id: 1 })
    const cdp = await page.context().newCDPSession(page)
    const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    for (const end of ['touchCancel', 'touchEnd']) {
      await touch('touchStart', point(0.35))
      await touch('touchMove', point(0.65))
      await expect.poll(() => blue(page)).toBeGreaterThan(10)
      await touch(end)
      if (end === 'touchCancel') {
        expect(await save(page)).toEqual([])
        await expect.poll(() => blue(page)).toBe(0)
      }
    }
    await expect.poll(() => blue(page)).toBeGreaterThan(10)
    // The narrow layout hides the status badge while autosave still updates its title.
    await expect(page.locator('#status')).toHaveAttribute('title', /자동 저장됨/)
    await page.reload()
    await expect.poll(() => blue(page)).toBeGreaterThan(10)
  })
})
