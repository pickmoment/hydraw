import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { setup } from './canvas-helpers.js'
import { smile } from '../src/animation/sample.js'

test('animation preview and export with a held background', async ({ page }) => {
  const scene = smile()
  const bg = scene.tracks[0][0].items
  for (let i = 0; i < 600; i++)
    bg.push({ ...bg[2], id: 'bg' + i, m: [0.1, 0, 0, 0.1, (i % 30) * 40, Math.floor(i / 30) * 44] })
  await setup(page)
  await page.locator('#top [data-action=animation]').click()
  await page.getByRole('button', { name: /^애니메이션 메뉴/ }).click()
  await page.locator('[data-action="animation:library"]').click()
  await page.locator('#animationFile').setInputFiles({
    name: 'performance.hydraw-anim',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(scene)),
  })
  await page.locator('#top .primary').click()
  const dialog = page.locator('.animation-output')
  // Count painting work rather than asserting machine-dependent timings.
  const perf = await dialog.evaluate((el) => {
    const slider = el.querySelector('[type=range]')
    const create = document.createElement
    const fill = CanvasRenderingContext2D.prototype.fill
    let alloc = 0,
      fills = 0
    document.createElement = function (...args) {
      if (args[0] === 'canvas') alloc++
      return create.apply(this, args)
    }
    CanvasRenderingContext2D.prototype.fill = function (...args) {
      fills++
      return fill.apply(this, args)
    }
    try {
      for (let i = 0; i < 24; i++) {
        slider.value = i
        slider.dispatchEvent(new Event('input'))
      }
      return { alloc, fills }
    } finally {
      document.createElement = create
      CanvasRenderingContext2D.prototype.fill = fill
    }
  })
  expect(perf.alloc).toBe(0)
  expect(perf.fills).toBeGreaterThan(0)
  expect(perf.fills).toBeLessThan(24)
  await dialog.locator('[name=format]').selectOption('zip')
  await dialog.locator('[name=size]').selectOption('480')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    dialog.locator('[data-save]').click(),
  ])
  const data = await readFile(await file.path())
  const frames = unzipSync(data)
  expect(Object.keys(frames)).toHaveLength(24)
  expect(Buffer.compare(frames['frame-0007.png'], frames['frame-0012.png'])).toBe(0)
  expect(Buffer.compare(frames['frame-0001.png'], frames['frame-0007.png'])).not.toBe(0)
})
