import { test, expect } from '@playwright/test'
import { openGallery, setup, save } from './canvas-helpers.js'

const svg = {
  name: '나뭇잎.SVG',
  mimeType: 'image/svg+xml',
  buffer: Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="#54b281"/></svg>',
  ),
}

async function choose(page, button, accept) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button.click()])
  await expect(page.locator('#file')).toHaveAttribute('accept', accept)
  return chooser
}

test('project open and photo import reject an SVG even when the picker filter is overridden', async ({
  page,
}) => {
  await setup(page)
  const [project] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.keyboard.press('Control+o'),
  ])
  await expect(page.locator('#file')).toHaveAttribute('accept', '.hydraw')
  await project.setFiles(svg)
  await expect(page.locator('#toast')).toContainText('.hydraw')
  await page.locator('#top .title').click()
  await page.locator('#panel').getByRole('button', { name: '삽입', exact: true }).click()
  const photo = await choose(
    page,
    page.getByRole('button', { name: '사진 밑그림 추가' }),
    '.png,.jpg,.jpeg,.webp',
  )
  await photo.setFiles(svg)
  await expect(page.locator('#toast')).toContainText('PNG')
  expect(await save(page)).toEqual([])
})

test('unsupported project and backup versions leave the current drawing intact', async ({ page }) => {
  const { click } = await setup(page)
  await page.keyboard.press('p')
  await click(200, 200)
  const before = await save(page)
  for (const extension of ['hydraw', 'hydraw-backup']) {
    await page.locator('#file').setInputFiles({
      name: 'unsupported.' + extension,
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ version: 1 })),
    })
    await expect(page.locator('#toast')).toContainText('v2')
    await expect(page.locator('#modal')).toBeHidden()
    expect(await save(page)).toEqual(before)
  }
})

test('adding SVG to the current drawing keeps its name and is one undo step', async ({ page }) => {
  await setup(page)
  await page.locator('#top .title').click()
  await page.locator('#panel').getByRole('button', { name: '삽입', exact: true }).click()
  const chooser = await choose(page, page.getByRole('button', { name: '현재 그림에 SVG 추가' }), '.svg')
  await chooser.setFiles(svg)
  await expect(page.locator('#toast')).toContainText('새 레이어')
  await expect(page.locator('#top .title')).toHaveText('제목 없는 그림')
  expect(await save(page)).toMatchObject([{ fill: '#54b281' }])
  await page.keyboard.press('Control+z')
  await expect(page.locator('#top .title')).toHaveText('제목 없는 그림')
  expect(await save(page)).toEqual([])
})

test('failed SVG creation leaves the library and next import target intact', async ({ page }) => {
  await page.goto('/')
  await openGallery(page)
  const chooser = await choose(page, page.getByRole('button', { name: 'SVG로 새 그림' }), '.svg')
  await chooser.setFiles({ ...svg, buffer: Buffer.from('<svg/>') })
  await expect(page.locator('#toast')).toContainText('SVG를 가져올 수 없어요')
  await page.locator('#file').setInputFiles(svg)
  await expect(page.locator('#toast')).toContainText('새 레이어')
  await page.locator('#top .drawing-library').click()
  await expect(page.locator('.drawing-list li')).toHaveCount(1)
})

for (const fromGallery of [true, false]) {
  const source = fromGallery ? 'gallery' : 'library'
  test(`SVG from the ${source} starts a new drawing and preserves the previous one`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto('/')
    await expect(page.locator('#top .title')).toBeVisible()
    const previous = await save(page)
    if (fromGallery) await openGallery(page)
    else await page.locator('#top .drawing-library').click()
    const button = page.getByRole('button', { name: 'SVG로 새 그림' })
    await expect(button).toBeVisible()
    expect(await button.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    if (fromGallery) {
      await page.locator('#canvasWidth').fill('0')
      await expect(button).toBeDisabled()
      await expect(page.getByRole('button', { name: '프로젝트 열기' })).toBeEnabled()
      await page.locator('#canvasWidth').fill('600')
    }
    const chooser = await choose(page, button, '.svg')
    await chooser.setFiles(svg)
    await expect(page.locator('#top .title')).toHaveText('나뭇잎')
    await expect(page.locator('#side .layer-button')).toHaveAccessibleName('레이어 1개 · 가져온 SVG')
    await expect(page.locator('#dock .tool.active')).toHaveText('선택')
    expect(await save(page)).toMatchObject([
      { fill: '#54b281', m: fromGallery ? [6, 0, 0, 6, 0, 150] : [9, 0, 0, 9, 150, 0] },
    ])
    await page.keyboard.press('Control+z')
    expect(await save(page)).toEqual(previous)
  })
}
