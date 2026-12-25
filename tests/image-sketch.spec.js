import { test, expect } from '@playwright/test'
import sharp from 'sharp'
import { setup, savedProject, openProjectFile, currentFrame, toolOptions } from './canvas-helpers.js'

async function convert(page, { shortcut = false, drawing } = {}) {
  drawing ??= shortcut
    ? '<rect width="160" height="120" fill="white"/><rect x="25" y="25" width="110" height="70" stroke="#888" stroke-width="7" fill="none"/>'
    : '<path fill="red" d="M0 0H80V120H0Z"/><path fill="blue" d="M80 0H160V120H80Z"/>'
  const buffer = await sharp(Buffer.from('<svg width="160" height="120">' + drawing + '</svg>'))
    .png()
    .toBuffer()
  let entry
  if (shortcut) {
    await page.keyboard.press('b')
    await toolOptions(page)
    entry = page.getByRole('button', { name: '이미지로 밑그림 만들기', exact: true })
  } else {
    await page.locator('#top .title').click()
    entry = page.getByRole('button', { name: /^이미지.*변환/ })
    await expect(entry).toHaveCount(1)
  }
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), entry.click()])
  await chooser.setFiles({ name: '바다.png', mimeType: 'image/png', buffer })
  const modal = page.getByRole('dialog', { name: '이미지 변환', exact: true })
  await expect(modal.locator(`[data-output=${shortcut ? 'sketch' : 'shapes'}]`)).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  return modal
}

test('shared guides fill on both sides, reveal hidden guides and survive project import', async ({
  page,
}) => {
  const { click } = await setup(page)
  await page.keyboard.press('3')
  const modal = await convert(page)
  await modal.getByRole('button', { name: '밑그림', exact: true }).click()
  await expect(modal.getByRole('status')).toHaveText('점선 3개')
  const image = modal.locator('canvas')
  await modal.getByLabel('원본 비춰 보기').check()
  await modal.getByRole('button', { name: '원본 비교' }).click()
  await expect(modal.locator('#shape-probe')).toBeHidden()
  await modal.locator('#shape-original').click()
  await image.click({ position: { x: 30, y: 30 } })
  await expect(modal.locator('#shape-probe')).toContainText('시험 채색 1곳')
  await modal.locator('#shapes-add').click()
  await expect(page.locator('#overlay [data-divider]')).toHaveCount(3)
  const { layers, data } = await savedProject(page)
  expect(layers[1].items).toEqual([])
  expect(layers[1].dividers).toHaveLength(3)
  await page.keyboard.press('Control+z')
  expect((await savedProject(page)).layers).toHaveLength(1)
  await openProjectFile(page, data)
  expect((await savedProject(page)).layers[1].dividers).toEqual(layers[1].dividers)
  await page.keyboard.press('f')
  await click(290, 430)
  await click(920, 430)
  const result = await savedProject(page)
  expect(result.layers.flatMap((l) => l.items)).toHaveLength(2)
})

test('offline touch preview extracts a single closed centerline and honors threshold', async ({
  browser,
}, info) => {
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 360, height: 740 },
  })
  try {
    await setup(page, '', true)
    const modal = await convert(page, { shortcut: true })
    await modal.getByLabel('밑그림 방식').selectOption('ink')
    await expect(modal.getByRole('status')).toHaveText('점선 1개')
    await modal.locator('#shape-threshold').press('Home')
    await expect(modal.locator('#shapes-add')).toBeDisabled()
    await expect(modal.getByRole('status')).toContainText('선이 없어요')
    await modal.locator('#shape-threshold').press('End')
    await expect(modal.getByRole('status')).toHaveText('점선 1개')
    await modal.locator('canvas').tap()
    await expect(modal.locator('#shape-probe')).toContainText('시험 채색 1곳')
    await page.screenshot({ path: info.outputPath('ink-touch.png') })
    expect(await modal.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await modal.locator('#shapes-new').tap()
    const { layers } = await savedProject(page)
    expect(layers).toHaveLength(1)
    expect(layers[0].items).toHaveLength(0)
    expect(layers[0].dividers).toHaveLength(1)
    expect(layers[0].dividers[0]).toMatch(/z$/i)
  } finally {
    await page.close()
  }
})

test('contour methods preview paintable regions and import just the chosen outline', async ({
  page,
}, info) => {
  const { click } = await setup(page)
  const modal = await convert(page, {
    drawing: `<rect width="160" height="120" fill="white"/>
      <rect x="20" y="10" width="120" height="100" fill="#1166cc"/>
      <rect x="60" y="40" width="40" height="40" fill="#ffbb00"/>`,
  })
  const sketch = modal.getByRole('button', { name: '밑그림', exact: true })
  const method = modal.getByLabel('밑그림 방식')
  const sensitivity = modal.getByRole('slider', { name: /윤곽선 민감도/ })
  const status = modal.getByRole('status')
  await sketch.click()
  await method.selectOption({ label: '주요 윤곽선' })
  await expect(status).toHaveText('점선 2개')
  await expect(modal.getByLabel('최대 색상 수')).toBeHidden()
  await expect(sensitivity).toHaveValue('50')
  await sensitivity.press('ArrowRight')
  await expect(status).toHaveText('점선 2개')
  await modal.locator('canvas').click()
  await expect(modal.locator('#shape-probe')).toContainText('시험 채색 1곳')
  await method.selectOption({ label: '외곽선만' })
  await expect(status).toHaveText('점선 1개')
  await expect(modal.locator('#shape-probe')).not.toContainText('1곳')
  await modal.locator('[data-output=both]').click()
  await expect(sensitivity).toBeHidden()
  await expect(status).toHaveText('3색 · 도형 3개 · 점선 3개')
  await sketch.click()
  await expect(method).toHaveValue('outline')
  await expect(sensitivity).toHaveValue('51')
  await expect(status).toHaveText('점선 1개')
  await modal.getByLabel('원본 비춰 보기').check()
  await modal.locator('canvas').click()
  await expect(modal.locator('#shape-probe')).toContainText('시험 채색 1곳')
  await modal.screenshot({ path: info.outputPath('outline.png') })
  await modal.locator('#shapes-add').click()
  const { layers } = await savedProject(page)
  expect(layers.at(-1).items).toEqual([])
  expect(layers.at(-1).dividers).toHaveLength(1)
  expect(layers.at(-1).dividers[0]).toMatch(/z$/i)
  await page.keyboard.press('f')
  await click(600, 450)
  await click(300, 450)
  expect((await savedProject(page)).layers.flatMap((l) => l.items)).toHaveLength(1)
})

test('offline outline sensitivity can recover a faint subject without reopening the image', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await setup(page, '', true)
  const modal = await convert(page, {
    drawing: `<rect width="160" height="120" fill="white"/>
      <circle cx="80" cy="60" r="42" fill="#ebebeb"/>`,
  })
  await modal.locator('[data-output=sketch]').click()
  await modal.getByLabel('밑그림 방식').selectOption('outline')
  await expect(modal.getByRole('status')).toContainText('선이 없어요')
  await expect(modal.locator('#shapes-add')).toBeDisabled()
  await modal.getByRole('slider', { name: /윤곽선 민감도/ }).press('End')
  await expect(modal.getByRole('status')).toHaveText('점선 1개')
  await expect(modal.locator('#shapes-add')).toBeEnabled()
  expect(await modal.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await modal.getByLabel('밑그림 방식').selectOption('contours')
  await expect(modal.getByRole('status')).toHaveText('점선 1개')
  await modal.locator('#shapes-new').click()
  const { layers } = await savedProject(page)
  expect(layers[0].dividers).toHaveLength(1)
})

test('importing both creates aligned layers and local look applies only to the imported layer', async ({
  page,
}, info) => {
  await setup(page, '<rect x="20" y="20" width="50" height="50" fill="red"/>')
  const before = (await savedProject(page)).layers
  const modal = await convert(page)
  await modal.locator('[data-output=both]').click()
  await expect(modal.getByRole('status')).toHaveText('2색 · 도형 2개 · 점선 3개')
  await modal.getByLabel('변환 후 화풍 편집').check()
  await page.screenshot({ path: info.outputPath('both.png') })
  await modal.locator('#shapes-add').click()
  await expect(page.locator('#look-status')).toHaveText(/^2개 면/)
  await expect(page.locator('.art-looks [data-scope=face]')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.art-looks [data-look=pop]').click()
  await page.locator('#look-apply').click()
  const { layers, data } = await savedProject(page)
  expect(currentFrame(data).look).toBeUndefined()
  expect(layers.slice(0, -2)).toEqual(before)
  expect(layers.at(-2).dividers).toHaveLength(3)
  const shapes = layers.at(-1).items
  expect(shapes).toHaveLength(2)
  expect(shapes.every((item) => item.look === 'pop')).toBe(true)
  expect(shapes[0].m[4]).toBeCloseTo(2.667, 2)
  await page.keyboard.press('Control+z')
  expect((await savedProject(page)).layers.at(-1).items[0].look).toBeUndefined()
  await page.keyboard.press('Control+z')
  expect((await savedProject(page)).layers).toEqual(before)
})

test('urban sketch on a converted layer preserves the original faces and the layer below', async ({
  page,
}) => {
  await setup(page, '<rect width="100" height="100" fill="orange"/>')
  const before = (await savedProject(page)).layers
  const modal = await convert(page)
  await modal.getByLabel('변환 후 화풍 편집').check()
  await modal.locator('#shapes-add').click()
  await page.locator('.art-looks [data-look=urban]').click()
  await page.locator('#look-strength').fill('62')
  await page.locator('#look-apply').click()
  const { data, layers } = await savedProject(page)
  expect(layers.slice(0, -1)).toEqual(before)
  const shapes = currentFrame({ ...data, index: data.index - 1 }).layers.at(-1).items
  expect(shapes).toHaveLength(2)
  expect(layers.at(-1).items).toEqual(
    shapes.map((item) => ({ ...item, look: 'urban', lookStrength: 0.62 })),
  )
  await openProjectFile(page, data)
  expect((await savedProject(page)).layers).toEqual(layers)
})

test('a new drawing defaults to document look and cancel preserves only the conversion', async ({
  page,
}) => {
  await setup(page)
  const modal = await convert(page)
  await modal.getByLabel('변환 후 화풍 편집').check()
  await modal.locator('#shapes-new').click()
  await expect(page.locator('.art-looks [data-scope=all]')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  const { layers, data } = await savedProject(page)
  expect(currentFrame(data).look).toBeUndefined()
  expect(layers[0].items).toHaveLength(2)
  expect(layers[0].dividers).toBeUndefined()
})
