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
