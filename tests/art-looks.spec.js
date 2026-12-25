import { test, expect } from '@playwright/test'
import { setup, savedProject, save, openProjectFile, currentFrame } from './canvas-helpers.js'

const picture = `<path fill="tomato" d="M60 60H540V420H60Z"/>
  <path fill="#ff6347" d="M660 60H1140V420H660Z"/>
  <path fill="#3377ee" d="M60 480H1140V840H60Z"/>`

async function open(page, scope) {
  await page.locator('#top .title').click()
  await page.locator('[data-action=artLooks]').click()
  await page.locator('.art-looks [data-scope=' + scope + ']').click()
  const canvas = page.locator('#look-preview')
  const bounds = await canvas.boundingBox()
  return (x, y) => [bounds.x + bounds.width * x, bounds.y + bounds.height * y]
}

test('styles preview, compare, cancel and commit selected coats as a single undo', async ({ page }) => {
  await setup(page, picture)
  const initial = await savedProject(page)
  await open(page, 'all')
  await page.locator('.art-looks [data-look=print]').click()
  await page.locator('#look-compare').click()
  await expect(page.locator('#look-apply')).toBeDisabled()
  await page.keyboard.press('Escape')
  expect((await savedProject(page)).data.records).toEqual(initial.data.records)
  const xy = await open(page, 'color')
  await page.mouse.click(...xy(0.25, 0.25))
  await expect(page.locator('#look-status')).toContainText('2개 면')
  await page.locator('.art-looks [data-scope=face]').click()
  await page.mouse.click(...xy(0.75, 0.25))
  await expect(page.locator('#look-status')).toContainText('1개 면')
  await page.mouse.click(...xy(0.25, 0.75))
  await page.locator('.art-looks [data-look=pop]').click()
  await page.locator('#look-strength').fill('67')
  await page.locator('#look-apply').click()
  const { data, layers } = await savedProject(page)
  expect(data.index).toBe(initial.data.index + 1)
  const source = initial.layers.flatMap((l) => l.items)
  expect(layers.flatMap((l) => l.items)).toEqual(
    source.map((item, i) => (i === 1 ? item : { ...item, look: 'pop', lookStrength: 0.67 })),
  )
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual(source)
  await open(page, 'all')
  await page.locator('.art-looks [data-look=vintage]').click()
  await page.locator('#look-apply').click()
  expect(currentFrame((await savedProject(page)).data).look).toBe('vintage')
  expect(await save(page)).toEqual(source)
})

test('urban sketch keeps thin ink inside the face and restores the original at zero', async ({
  page,
}) => {
  await setup(page, picture)
  const original = await save(page)
  await open(page, 'all')
  await page.getByRole('dialog').getByRole('button', { name: '어반 스케치' }).click()
  const preview = page.locator('#look-preview')
  async function sample() {
    await expect(preview).not.toHaveAttribute('aria-busy', 'true')
    return preview.evaluate((canvas) => {
      const x = canvas.width / 20
      const pixels = canvas.getContext('2d').getImageData(x - 1, 192, 128, 1).data
      return Array.from(pixels.filter((_, i) => i % 4 === 1))
    })
  }
  await page.locator('#look-strength').fill('100')
  const ink = await sample()
  expect(ink[1]).toBeLessThan(ink[5])
  expect(new Set(ink.slice(5)).size).toBeGreaterThan(5)
  await page.locator('#look-strength').fill('0')
  const zero = await sample()
  expect(zero[0]).toBe(ink[0])
  await page.locator('#look-compare').click()
  expect(await sample()).toEqual(zero)
  await page.locator('#look-compare').click()
  await page.locator('#look-strength').fill('100')
  expect(await sample()).toEqual(ink)
  await page.locator('#look-apply').click()
  const { data } = await savedProject(page)
  expect(currentFrame(data)).toMatchObject({ look: 'urban', lookStrength: 1 })
  await openProjectFile(page, data)
  expect(await save(page)).toEqual(original)
  await open(page, 'all')
  expect(await sample()).toEqual(ink)
})

test('brush preview clips to the starting face and reopens as one vector patch', async ({ page }) => {
  await setup(page, picture)
  const xy = await open(page, 'brush')
  await page.locator('.art-looks [data-look=print]').click()
  const preview = page.locator('#look-preview')
  const pixels = () =>
    preview.evaluate((c) =>
      [0.2, 0.4, 0.8].map((x) =>
        Array.from(c.getContext('2d').getImageData(x * c.width, c.height * 0.25, 1, 1).data),
      ),
    )
  const ready = () => expect(preview).not.toHaveAttribute('aria-busy', 'true')
  await ready()
  const before = await pixels()
  await page.mouse.move(...xy(0.32, 0.25))
  await page.mouse.down()
  await page.mouse.move(...xy(0.9, 0.25), { steps: 6 })
  await page.mouse.up()
  await ready()
  const after = await pixels()
  expect(after[0]).toEqual(before[0])
  expect(after[1]).not.toEqual(before[1])
  expect(after[2]).toEqual(before[2])
  await page.locator('#look-compare').click()
  await ready()
  expect(await pixels()).toEqual(before)
  await page.locator('#look-compare').click()
  await page.locator('#look-apply').click()
  const { data, layers } = await savedProject(page)
  const items = layers.flatMap((l) => l.items)
  expect(items[0].patches).toEqual([
    { d: expect.any(String), fill: items[0].fill, look: 'print', lookStrength: 0.75 },
  ])
  expect(items[1].patches).toBeUndefined()
  await openProjectFile(page, data)
  expect(await save(page)).toEqual(items)
})

test.describe('touch targeting', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 } })
  test('aims 56 CSS pixels above contact and clears the cursor on release', async ({ page }) => {
    await setup(page, picture)
    await open(page, 'color')
    await page.locator('#look-offset').click()
    const dialog = page.locator('#modal')
    expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1)
    const box = await page.locator('#look-preview').boundingBox()
    const point = { id: 1, x: box.x + box.width * 0.25, y: box.y + box.height * 0.25 + 56 }
    const cdp = await page.context().newCDPSession(page)
    const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    await touch('touchStart', point)
    const tip = await page.locator('.look-tip').boundingBox()
    expect(Math.abs(point.y - tip.y - tip.height / 2 - 56)).toBeLessThan(1)
    await touch('touchStart', point, { ...point, id: 2, x: point.x + box.width * 0.5 })
    await touch('touchEnd')
    await expect(page.locator('.look-tip')).toBeHidden()
    await expect(page.locator('#look-status')).toContainText('0개 면')
    await page.touchscreen.tap(point.x, point.y)
    await expect(page.locator('.look-tip')).toBeHidden()
    await expect(page.locator('#look-status')).toContainText('2개 면')
  })
})
