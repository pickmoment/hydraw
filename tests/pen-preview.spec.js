import { test, expect } from '@playwright/test'
import { refresh } from '../src/scene/source.js'
import { setup, save } from './canvas-helpers.js'

// Send a burst of pen samples between paints, including one immediately
// before release. Real mouse down/up provides browser pointer capture.
async function stroke(page, end) {
  const art = await page.locator('#art').boundingBox()
  await page.mouse.move(art.x + art.width / 6, art.y + art.height / 2)
  await page.mouse.down()
  await page.evaluate(async (end) => {
    const stage = document.querySelector('#stage')
    const rect = document.querySelector('#art').getBoundingClientRect()
    for (let i = 1; i <= 320; i++) {
      stage.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerType: 'pen',
          pointerId: 1,
          buttons: 1,
          pressure: ((i % 10) + 1) / 10,
          tiltX: 15,
          tiltY: -8,
          clientX: rect.x + (rect.width * (200 + i * 2)) / 1200,
          clientY: rect.y + (rect.height * (450 + 60 * Math.sin(i * 0.14))) / 900,
        }),
      )
      if (i % 60 === 0) await new Promise(requestAnimationFrame)
    }
    stage.dispatchEvent(new PointerEvent(end, { pointerId: 1, pointerType: 'mouse' }))
  }, end)
  await page.mouse.up()
}

test('releasing a fast mirrored stroke saves both complete outlines before the next paint', async ({
  page,
}) => {
  await setup(page)
  await page.locator('[data-action="panel:sym"]').click()
  await page.locator('#panel').getByText('켬', { exact: true }).click()
  await page.locator('[data-action="tool:pen"]').click()
  await stroke(page, 'pointerup')
  const items = await save(page)
  expect(items).toHaveLength(2)
  const [head, copy] = items
  expect(head.points).toHaveLength(321)
  expect(head.points.at(-1)).toMatchObject({ tiltX: 15, tiltY: -8 })
  expect(head.points.at(-1).p).toBeCloseTo(0.1)
  const full = { ...head }
  refresh(full)
  expect(head.spine).toBe(full.spine)
  expect(head.d).toBe(full.d)
  expect(copy.points).toEqual(head.points)
  expect(copy.spine).toBe(full.spine)
  expect(copy.d).toBe(full.d)
  expect(copy.m).toBeDefined()
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([])
  await page.keyboard.press('Control+y')
  expect(await save(page)).toEqual(items)
})

test('a live pen stroke keeps earlier paint visible without retracing it until release', async ({
  page,
}) => {
  const { drag } = await setup(page)
  await page.keyboard.press('p')
  await page.locator('#colors').getByTitle('#afe475').click()
  await drag(200, 300, 800, 300)
  await page.locator('#colors').getByTitle('#73c7f4').click()
  const art = page.locator('#art')
  const box = await art.boundingBox()
  await page.evaluate(async () => {
    await new Promise(requestAnimationFrame)
    const proto = CanvasRenderingContext2D.prototype
    const fill = proto.fill
    window.retraced = 0
    proto.fill = function (...args) {
      if (this.fillStyle === '#afe475') window.retraced++
      return fill.apply(this, args)
    }
  })
  const sample = () =>
    art.evaluate(async (canvas) => {
      await new Promise(requestAnimationFrame)
      const pixel = (y) =>
        Array.from(canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height * y, 1, 1).data)
      return { pixels: [pixel(1 / 3), pixel(2 / 3)], retraced: window.retraced }
    })
  const y = box.y + (box.height * 2) / 3
  await page.mouse.move(box.x + box.width / 6, y)
  await page.mouse.down()
  await page.mouse.move(box.x + (box.width * 2) / 3, y, { steps: 4 })
  const live = await sample()
  expect(live.retraced).toBe(0)
  expect(live.pixels).toEqual([
    [175, 228, 117, 255],
    [115, 199, 244, 255],
  ])
  await page.mouse.up()
  const committed = await sample()
  expect(committed.retraced).toBeGreaterThan(0)
  expect(committed.pixels).toEqual(live.pixels)
})

test('canceling a pending preview leaves the next stroke and its undo history clean', async ({
  page,
}) => {
  const { click } = await setup(page)
  await page.keyboard.press('p')
  await stroke(page, 'pointercancel')
  await click(270, 300)
  const items = await save(page)
  expect(items).toHaveLength(1)
  expect(items[0].points).toHaveLength(1)
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([])
})

test('live ink stays inside its clipping base and uses the layer opacity once', async ({ page }) => {
  await setup(page, '<rect x="400" y="200" width="400" height="500" fill="#000000"/>')
  await page.keyboard.press('p')
  await page.locator('#colors').getByTitle('#73c7f4').click()
  await page.keyboard.press('l')
  const panel = page.locator('#panel')
  await panel.getByTitle('새 레이어', { exact: true }).click()
  await panel.getByTitle('아래 레이어 영역에만 그리기').click()
  await page.getByRole('slider', { name: '레이어 불투명도' }).evaluate((slider) => {
    slider.value = 50
    slider.dispatchEvent(new Event('input', { bubbles: true }))
    slider.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page.keyboard.press('Escape')
  const art = page.locator('#art')
  const box = await art.boundingBox()
  const sample = () =>
    art.evaluate(async (canvas) => {
      await new Promise(requestAnimationFrame)
      const ctx = canvas.getContext('2d')
      return [0.25, 0.5, 0.75].map((x) =>
        Array.from(ctx.getImageData(canvas.width * x, canvas.height / 2, 1, 1).data),
      )
    })
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width / 6, y)
  await page.mouse.down()
  await page.mouse.move(box.x + (box.width * 5) / 6, y, { steps: 8 })
  const live = await sample()
  await page.mouse.up()
  expect(live[0]).toEqual([255, 255, 255, 255])
  expect(live[2]).toEqual(live[0])
  expect(Math.abs(live[1][2] - 122)).toBeLessThanOrEqual(1)
  expect(await sample()).toEqual(live)
})

test('releasing a stroke preserves the pen settings being edited', async ({ page }) => {
  const { drag } = await setup(page)
  await page.keyboard.press('p')
  const presets = page.locator('#properties .brush-library')
  await presets.locator('summary').click()
  const name = presets.getByRole('textbox')
  await name.fill('시험용 펜')
  await drag(200, 450, 900, 450)
  await expect(name).toHaveValue('시험용 펜')
  expect(await save(page)).toHaveLength(1)
})
