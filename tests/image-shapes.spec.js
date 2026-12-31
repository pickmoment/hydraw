import { test, expect } from '@playwright/test'
import sharp from 'sharp'
import { setup, save, savedProject, openProjectFile, toolOptions } from './canvas-helpers.js'

async function choose(page, file) {
  await page.locator('#top .title').click()
  await page.locator('#panel').getByRole('button', { name: '삽입', exact: true }).click()
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: '이미지 변환 도형 · 밑그림', exact: true }).click(),
  ])
  await chooser.setFiles(file)
}

async function artwork() {
  const buffer = await sharp(
    Buffer.from(`<svg width="120" height="90" xmlns="http://www.w3.org/2000/svg">
    <path fill="red" d="M10 10H40V40H10Z M80 10H110V40H80Z"/>
    <rect x="50" y="50" width="20" height="30" fill="blue"/>
    <rect x="80" y="50" width="30" height="30" fill="green"/>
  </svg>`),
  )
    .png()
    .toBuffer()
  return { name: '색종이.PNG', mimeType: 'image/png', buffer }
}

test('bitmap regions become editable shapes with independent colors, transforms and nodes', async ({
  page,
}) => {
  const { click, color, drag } = await setup(page)
  await choose(page, await artwork())
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('status')).toHaveText('3색 · 도형 4개')
  await dialog.getByLabel('최대 색상 수').selectOption('2')
  await expect(dialog.getByRole('status')).toHaveText('2색 · 도형 4개')
  await dialog.getByLabel('최대 색상 수').selectOption('8')
  await dialog.getByLabel('세부 묘사').selectOption({ label: '세밀하게' })
  await dialog.getByRole('button', { name: '새 레이어로 추가' }).click()
  const { layers } = await savedProject(page)
  expect(layers).toHaveLength(2)
  expect(layers[1]).toMatchObject({ name: '이미지 도형', locked: false })
  const shapes = layers[1].items
  expect(shapes.map((s) => s.fill)).toEqual(['#ff0000', '#ff0000', '#0000ff', '#008000'])
  expect(shapes.every((s) => s.d && !s.raster)).toBe(true)
  expect(shapes[0].m).toEqual([10, 0, 0, 10, 0, 0])
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([])
  await page.keyboard.press('Control+Shift+z')
  await click(250, 250)
  await color(2)
  await drag(250, 250, 350, 350)
  const moved = await save(page)
  expect(moved[0].fill).not.toBe(shapes[0].fill)
  expect(moved[0].m[4]).toBeGreaterThan(80)
  expect(moved.slice(1)).toEqual(shapes.slice(1))
  await toolOptions(page)
  await page.getByRole('button', { name: '노드 편집', exact: true }).click()
  await expect(page.locator('#overlay [data-handle=node]')).toHaveCount(4)
  await drag(200, 200, 260, 240)
  const { data, layers: edited } = await savedProject(page)
  expect(edited[1].items[0].d).not.toBe(shapes[0].d)
  await openProjectFile(page, data)
  expect(await save(page)).toEqual(edited[1].items)
})

test('offline preview can be cancelled or opened at source size in a separate drawing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await setup(page, '', true)
  const image = await artwork()
  await choose(page, image)
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('status')).toContainText('도형 4개')
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await page.keyboard.press('Escape')
  expect(await save(page)).toEqual([])
  await choose(page, image)
  await dialog.getByRole('button', { name: '새 그림으로 열기' }).click()
  await expect(page.locator('#top .title')).toHaveText('색종이')
  const { layers } = await savedProject(page)
  expect(layers).toHaveLength(1)
  expect(layers[0].items[0].m).toEqual([1, 0, 0, 1, 0, 0])
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([])
})

test('invalid and empty images do not change the drawing', async ({ page }) => {
  await setup(page)
  const file = await artwork()
  await choose(page, { ...file, buffer: Buffer.from('not a png') })
  await expect(page.locator('#toast')).toContainText('변환할 수 없어요')
  const empty = await sharp({ create: { width: 20, height: 20, channels: 4, background: '#0000' } })
    .png()
    .toBuffer()
  await choose(page, { ...file, buffer: empty })
  await expect(page.locator('.image-shapes [role=status]')).toContainText('변환할 색 영역이 없어요')
  await expect(page.locator('#shapes-add')).toBeDisabled()
  await expect(page.locator('#shapes-new')).toBeDisabled()
  await page.keyboard.press('Escape')
  expect(await save(page)).toEqual([])
})

test('ultra mode previews, edits, saves and reloads 10,000 separate shapes in 256 colors', async ({
  page,
}) => {
  const { click, color } = await setup(page)
  const pixels = Buffer.alloc(100 * 100 * 3)
  for (let i = 0; i < 10000; i++) pixels.fill(i % 256, i * 3, i * 3 + 3)
  const buffer = await sharp(pixels, { raw: { width: 100, height: 100, channels: 3 } })
    .png()
    .toBuffer()
  await choose(page, { name: 'grid.png', mimeType: 'image/png', buffer })
  const dialog = page.getByRole('dialog')
  const mode = dialog.getByLabel('변환 모드')
  const regions = dialog.getByLabel('최대 도형 수')
  const colors = dialog.getByLabel('최대 색상 수')
  for (const [label, max, n] of [
    ['기본', 512, 32],
    ['고화질', 2000, 64],
    ['정밀', 5000, 128],
    ['초정밀', 10000, 256],
  ]) {
    await mode.selectOption({ label })
    await expect(regions).toHaveValue(String(max))
    await expect(colors).toHaveValue(String(n))
  }
  await expect(dialog.getByRole('status')).toHaveText('256색 · 도형 10,000개')
  await regions.selectOption('2000')
  await expect(mode).toHaveValue('custom')
  await expect(dialog.getByRole('status')).toContainText('도형 2,000개')
  await regions.selectOption('10000')
  await expect(dialog.getByRole('status')).toHaveText('256색 · 도형 10,000개')
  await page.locator('#shapes-add').click()
  await expect(page.locator('#status')).toHaveAttribute('title', /저장됨/)
  const items = await save(page)
  expect(items).toHaveLength(10000)
  expect(new Set(items.map((s) => s.fill)).size).toBe(256)
  await click(154.5, 4.5)
  await color(2)
  await expect(page.locator('#status')).toHaveAttribute('title', /저장됨/)
  await page.reload()
  await expect(page.locator('#status')).toHaveAttribute('title', /저장됨/)
  const edited = await save(page)
  expect(edited).toHaveLength(10000)
  expect(edited[0].fill).not.toBe(items[0].fill)
  expect(edited[9999]).toEqual(items[9999])
})

test('JPEG, WebP and BMP decode into fitted paths', async ({ page }) => {
  await setup(page)
  const solid = sharp({ create: { width: 1600, height: 800, channels: 3, background: '#3456ab' } })
  for (const format of ['jpeg', 'webp']) {
    await choose(page, {
      name: 'wide.' + format,
      mimeType: 'image/' + format,
      buffer: await solid.toFormat(format).toBuffer(),
    })
    await page.locator('#shapes-add').click()
    expect((await save(page)).at(-1)).toMatchObject({ m: [1.875, 0, 0, 1.875, 0, 150] })
  }
  // One 24-bit red pixel, padded to the four-byte BMP row stride.
  const buffer = Buffer.from(
    '424d3a0000000000000036000000280000000100000001000000010018000000000004000000' +
      '000000000000000000000000000000000000ff00',
    'hex',
  )
  await choose(page, { name: 'pixel.bmp', mimeType: 'image/bmp', buffer })
  await page.locator('#shapes-add').click()
  expect((await save(page)).at(-1)).toMatchObject({ fill: '#ff0000', m: [900, 0, 0, 900, 150, 0] })
})
