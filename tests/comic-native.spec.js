import { test, expect } from '@playwright/test'
import { setup, downloadText, currentFrame, savedProject } from './canvas-helpers.js'

const cmd = (page, key) =>
  page
    .locator('[data-cmd="' + key + '"]:visible')
    .first()
    .click()
const bookFile = async (page) => JSON.parse(await downloadText(page, () => cmd(page, 'save')))
const open = async (page) => {
  await page.locator('#top .logo').click()
  await page.locator('.gallery-comic').click()
}
async function stroke(page) {
  const box = await page.locator('#art').boundingBox()
  await page.keyboard.press('p')
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.4)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.6, { steps: 12 })
  await page.mouse.up()
}
const apply = async (page) => {
  await page.locator('.comic-return [data-action=comicApply]').click()
  await expect(page.locator('.toon-editor')).toBeVisible()
}
test('native drawing stays layered across editing, shelf, templates and file reopen', async ({
  page,
}, info) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await setup(page, '<rect x="150" y="250" width="500" height="300" fill="#50ae80"/>')
  const original = await savedProject(page)
  await open(page)
  await cmd(page, 'new')
  await cmd(page, 'actor')
  await cmd(page, 'mine')
  await cmd(page, 'art:0')
  await cmd(page, 'editDrawing')
  await expect(page.locator('.comic-return')).toBeVisible()
  await expect(page.locator('#top [data-action=undo]')).toBeDisabled()
  await stroke(page)
  await expect(page.locator('#top [data-action=undo]')).toBeEnabled()
  await apply(page)
  await cmd(page, 'storeActor')
  await page.locator('.toon-pop input').fill('여름')
  await cmd(page, 'confirm')
  await cmd(page, 'cover')
  await page.locator('select[name=hero]').selectOption('0')
  await page.locator('[name=headline]').fill('나의 하루')
  await page.locator('[name=subline]').fill('제1화')
  await page.screenshot({ path: info.outputPath('design.png') })
  await page.locator('.toon-form button[type=submit]').click()
  await cmd(page, 'template')
  await cmd(page, 'keep')
  const book = await bookFile(page)
  const drawing = book.pages[1].panels[0].items[0]
  expect(drawing.type).toBe('drawing')
  expect(book.version).toBe(2)
  const frame = currentFrame(book.assets[drawing.asset])
  expect(frame.layers).toHaveLength(original.layers.length)
  expect(frame.layers.flatMap((l) => l.items)).toHaveLength(2)
  expect(frame.layers.flatMap((l) => l.items).some((i) => i.spine)).toBe(true)
  expect(book.shelf[0].page.panels[0].items.find((i) => i.type === 'drawing').asset).toBe(drawing.asset)
  await cmd(page, 'home')
  const chooser = page.waitForEvent('filechooser')
  await cmd(page, 'import')
  await (
    await chooser
  ).setFiles({
    name: 'story.hydraw-comic',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(book)),
  })
  await cmd(page, 'cover')
  await page.locator('[name=template]').selectOption('0')
  await expect(page.locator('[name=headline]')).toHaveValue('나의 하루')
  await page.locator('[name=subline]').fill('제2화')
  await page.locator('.toon-form button[type=submit]').click()
  await cmd(page, 'layer:0')
  await cmd(page, 'editDrawing')
  await expect(page.locator('.comic-return')).toBeVisible()
  const saved = await savedProject(page)
  expect(saved.layers).toEqual(frame.layers)
  await stroke(page)
  await apply(page)
  const newer = await bookFile(page)
  expect(newer.pages[0].panels[0].items[0].asset).not.toBe(drawing.asset)
  expect(newer.pages[1].panels[0].items[0].asset).toBe(drawing.asset)
  expect(newer.pages[0].panels[0].items.some((i) => i.text === '제2화')).toBe(true)
  await cmd(page, 'exit')
  await expect(page.locator('.toon-editor')).toHaveCount(0)
  expect((await savedProject(page)).layers).toEqual(original.layers)
  expect(errors).toEqual([])
})

test('offline compact studio draws a panel, cancels changes and keeps native data', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page, '', true)
  await open(page)
  await cmd(page, 'new')
  await cmd(page, 'studio')
  await cmd(page, 'draw')
  await expect(page.locator('.comic-return')).toBeVisible()
  await page.screenshot({ path: info.outputPath('studio.png') })
  await stroke(page)
  await apply(page)
  const data = await bookFile(page)
  const item = data.pages[0].panels[0].items[0]
  expect(currentFrame(data.assets[item.asset]).layers[0].items[0].spine).toBeTruthy()
  await cmd(page, 'editDrawing')
  await stroke(page)
  page.once('dialog', (d) => d.accept())
  await page.locator('.comic-return [data-action=comicCancel]').click()
  expect(await bookFile(page)).toEqual(data)
})

test('actor expression layers and custom backdrops are reused without flattening', async ({
  page,
}, info) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await expect(page.locator('#top .title')).toHaveText('해안의 오후')
  const { data } = await savedProject(page)
  const layers = data.records[0].frame.layers
  expect(layers.length).toBeGreaterThan(1)
  layers.at(-1).name = '표정:미소'
  layers.at(-2).name = '표정:놀람'
  await open(page)
  await cmd(page, 'new')
  await cmd(page, 'actor')
  await cmd(page, 'mine')
  await page.locator('.toon-pop input[type=file]').setInputFiles({
    name: '내그림.hydraw',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  const expression = page.getByRole('combobox', { name: '표정', exact: true })
  await expression.selectOption('미소')
  await cmd(page, 'storeActor')
  await page.locator('.toon-pop input').fill('지수')
  await cmd(page, 'confirm')
  await cmd(page, 'script')
  await page.locator('.toon-script').fill('배경:우리집\n지수:놀랐어!\n표정:놀람')
  await cmd(page, 'compose')
  await expect(page.locator('.toon-side')).toContainText('우리집')
  await cmd(page, 'layer:1')
  await expect(expression).toHaveValue('놀람')
  await cmd(page, 'editDrawing')
  const edited = await savedProject(page)
  expect(edited.layers.at(-2).visible).toBe(true)
  expect(edited.layers.at(-1).visible).toBe(false)
  await page.locator('.comic-return [data-action=comicCancel]').click()
  await cmd(page, 'cover')
  await page.locator('.toon-form [name=art]').selectOption('0')
  await page.locator('.toon-form [name=headline]').fill('해안의 오후')
  await page.locator('.toon-form [name=subline]').fill('01   멀리서 온 편지')
  await page.locator('.toon-form [name=credit]').fill('그림  하이드로')
  await expect(page.locator('.toon-form button[type=submit]')).toBeEnabled()
  await page.screenshot({ path: info.outputPath('custom-cover.png') })
  await page.locator('.toon-form button[type=submit]').click()
  const book = await bookFile(page)
  expect(book.pages[0].panels[0].items[0].type).toBe('drawing')
  expect(book.pages[1].panels[0].items[0].variants.표정).toBe('미소')
  expect(book.pages[2].panels[0].items[1].variants.표정).toBe('놀람')
  expect(errors).toEqual([])
})

test('studio starts with figure or parts and keeps a reference out of the art asset', async ({
  page,
}) => {
  await page.goto('/')
  await open(page)
  await cmd(page, 'new')
  await cmd(page, 'actor')
  await cmd(page, 'addFigure')
  await expect(page.locator('.figure-editor')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('.comic-return [data-action=comicCancel]').click()
  await cmd(page, 'studio')
  await cmd(page, 'addSolid')
  await page.locator('[data-solid-add=box]').click()
  await page.locator('[data-solid-apply]').click()
  await expect(page.locator('[data-divider]').first()).toBeVisible()
  page.once('dialog', (dialog) => dialog.accept())
  await page.locator('.comic-return [data-action=comicCancel]').click()
  await cmd(page, 'bubble')
  await cmd(page, 'studio')
  await cmd(page, 'parts')
  await expect(page.locator('#part-library').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await stroke(page)
  await apply(page)
  const data = await bookFile(page)
  const art = data.pages[0].panels[0].items.find((i) => i.type === 'drawing')
  const frame = currentFrame(data.assets[art.asset])
  expect(frame.layers).toHaveLength(1)
  expect(frame.layers[0].items.some((i) => i.raster)).toBe(false)
})

test('an illustrated ending can be reused with new text in another episode', async ({ page }) => {
  await page.goto('/')
  await open(page)
  await page.locator('.toon-welcome .toon-title').fill('첫 화')
  await cmd(page, 'new')
  await cmd(page, 'ending')
  const form = page.locator('.toon-form')
  await form.locator('[name=art]').selectOption('0')
  await form.locator('[name=placement]').selectOption('fill')
  await form.locator('[name=subline]').fill('다음 주에 계속')
  await form.locator('button[type=submit]').click()
  await cmd(page, 'template')
  await expect(page.locator('.toon-pop select')).toHaveValue('ending')
  await cmd(page, 'keep')
  const original = await bookFile(page)
  await cmd(page, 'home')
  await page.locator('.toon-welcome .toon-title').fill('둘째 화')
  await cmd(page, 'new')
  await cmd(page, 'shelf')
  await cmd(page, 'bring')
  await cmd(page, 'use:0')
  await expect(form.locator('[name=subline]')).toHaveValue('다음 주에 계속')
  await form.locator('[name=subline]').fill('다음 화는 금요일에')
  await form.locator('button[type=submit]').click()
  const episode = await bookFile(page)
  const ending = episode.pages.at(-1)
  const [art, teaser] = ending.panels[0].items
  expect(ending.margin).toBe(0)
  expect(art.type).toBe('drawing')
  expect(teaser.text).toBe('다음 화는 금요일에')
  const firstArt = original.pages.at(-1).panels[0].items[0]
  expect(art.asset).not.toBe(firstArt.asset)
  expect(episode.assets[art.asset]).toEqual(original.assets[firstArt.asset])
  expect(episode.shelf[0].page.panels[0].items[1].text).toBe('다음 주에 계속')
})
