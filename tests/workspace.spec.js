import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { setup, save } from './canvas-helpers.js'

test('empty workspace clicks clear the selection while a drag preserves the tool', async ({ page }) => {
  const { drag, click } = await setup(page)
  const active = page.locator('#dock .tool.active')
  await expect(active).toHaveText('선택')
  await expect(page.locator('#dock .tool')).toHaveCount(7)
  await expect(page.locator('#dock .symmetry-tool')).toHaveText('대칭')
  await page.keyboard.press('p')
  await drag(300, 400, 600, 400)
  const box = await page.locator('#paper').boundingBox()
  const x = box.x + 120,
    y = box.y - 14
  await page.mouse.click(x, y)
  await expect(active).toHaveText('선택')
  await expect(page.locator('#overlay circle')).toHaveCount(0)
  await click(430, 400)
  await expect(page.locator('#overlay circle')).toHaveCount(5)
  await page.mouse.click(x, y)
  await expect(page.locator('#overlay circle')).toHaveCount(0)
  await page.keyboard.press('e')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 40, y + 60, { steps: 4 })
  await page.mouse.up()
  await expect(active).toHaveText('지우개')
  expect((await page.locator('#paper').boundingBox()).x).toBeCloseTo(box.x + 40)
  await page.keyboard.press('Escape')
  await expect(active).toHaveText('선택')
  expect(await save(page)).toHaveLength(1)
})

for (const width of [1440, 390]) {
  test('text properties are available before placement at ' + width + 'px', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 })
    const { click } = await setup(page)
    await page.locator('[data-action="tool:text"]').click()
    await expect(page.locator('.font-picker summary')).toBeVisible()
    await page.getByLabel('글자 크기').fill('92')
    await page.getByLabel('글자 굵기').selectOption('900')
    await page.screenshot({ path: info.outputPath('text-ready.png') })
    await click(350, 450)
    const field = page.locator('#text-editor')
    await expect(field).toBeFocused()
    await expect(field).toHaveCSS('font-size', '92px')
    await expect(field).toHaveCSS('font-weight', '900')
    await field.fill('파도')
    await page.keyboard.press('Control+Enter')
    await expect(page.locator('#dock .tool.active')).toHaveText('선택')
    const [item] = await save(page)
    expect(item.text).toMatchObject({ value: '파도', size: 92, weight: 900 })
  })
}

test('timelapse retains progress when changing speed and encodes the adjusted duration', async ({
  page,
}, info) => {
  await page.goto('/')
  await page.locator('[data-action=movie]').click()
  const speed = page.getByLabel('재생 속도')
  const seek = page.locator('#movie-seek')
  const play = page.locator('#movie-play')
  await expect(speed).toHaveValue('1')
  await seek.press('Home')
  await seek.press('ArrowRight')
  await seek.evaluate((el) => {
    el.value = '400'
    el.dispatchEvent(new Event('input'))
  })
  const duration = async () => Number((await page.locator('#movie-time').textContent()).split('/ 0:')[1])
  const normal = await duration()
  await speed.selectOption('0.25')
  await expect(seek).toHaveValue('400')
  expect(await duration()).toBeCloseTo(normal * 4, 0)
  await play.click()
  await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(400)
  await speed.selectOption('0.5')
  expect(Number(await seek.inputValue())).toBeGreaterThan(400)
  await expect(play).toContainText('일시 정지')
  await play.click()
  const paused = await seek.inputValue()
  await speed.selectOption('2')
  await expect(seek).toHaveValue(paused)
  const expected = await duration()
  expect(expected).toBeCloseTo(normal / 2, 0)
  await page.screenshot({ path: info.outputPath('movie.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: info.outputPath('mobile-movie.png') })
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#movie-export').click(),
  ])
  const data = await readFile(await file.path(), 'base64')
  const actual = await page.evaluate(
    (data) =>
      new Promise((resolve, reject) => {
        const video = document.createElement('video')
        video.onloadedmetadata = () => resolve(video.duration)
        video.onerror = () => reject(new Error('unreadable WebM'))
        video.src = 'data:video/webm;base64,' + data
      }),
    data,
  )
  expect(Math.abs(actual - expected)).toBeLessThan(0.15)
})
