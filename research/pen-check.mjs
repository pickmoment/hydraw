// Run after npm run build. Keep timing diagnostics separate from pass/fail tests.
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { preview } from 'vite'
import { penPresets } from '../src/geometry/pen-style.js'
import { setup, save } from '../tests/canvas-helpers.js'

const grid = Array.from(
  { length: 5000 },
  (_, i) => `<path fill="#aaccff" d="M${(i % 100) * 12} ${Math.floor(i / 100) * 18}h6v8h-6Z"/>`,
).join('')

async function stroke() {
  const stage = document.querySelector('#stage')
  const rect = document.querySelector('#art').getBoundingClientRect()
  const frame = () => new Promise(requestAnimationFrame)
  await frame()
  let previous = await frame()
  const costs = [],
    intervals = []
  for (let i = 0; i < 240; i++) {
    // Bracket the studio's animation callback with two callbacks for the
    // same frame. This excludes hardware latency and GPU presentation time.
    let start
    requestAnimationFrame(() => {
      start = performance.now()
    })
    for (let j = 1; j <= 5; j++) {
      const k = i * 5 + j
      stage.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 1,
          pointerType: 'pen',
          buttons: 1,
          pressure: 0.55 + 0.4 * Math.sin(k * 0.025),
          clientX: rect.x + rect.width * (0.5 + 0.395 * Math.sin(k * 0.009)),
          clientY: rect.y + rect.height * (0.5 + 0.12 * Math.sin(k * 0.043)),
        }),
      )
    }
    const now = await frame()
    costs.push(performance.now() - start)
    intervals.push(now - previous)
    previous = now
  }
  const release = performance.now()
  stage.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, pointerType: 'mouse' }))
  const up = performance.now() - release
  await frame()
  return { costs, intervals, up, upToPaint: performance.now() - release }
}

function percentile(samples, fraction) {
  const sorted = samples.toSorted((a, b) => a - b)
  return +sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))].toFixed(2)
}

const server = await preview({ preview: { host: '127.0.0.1', port: 4283 }, logLevel: 'error' })
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  for (const [tip, shapes] of [
    ['round', 0],
    ['taper', 0],
    ['flat', 0],
    ['round', 5000],
  ]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      baseURL: server.resolvedUrls.local[0],
    })
    await setup(page, shapes ? grid : '')
    await page.keyboard.press('p')
    if (tip !== 'round')
      await page.getByRole('button', { name: penPresets[tip].label, exact: true }).click()
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(250)
    const box = await page.locator('#art').boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    const { costs, intervals, up, upToPaint } = await page.evaluate(stroke)
    await page.mouse.up()
    const items = await save(page)
    const pen = items.at(-1)
    assert.equal(items.length, shapes + 1)
    assert.equal(pen.tip, tip)
    assert.ok(pen.points.length > 1100)
    console.log({
      tip,
      shapes,
      samples: pen.points.length,
      earlyMedianMs: percentile(costs.slice(10, 60), 0.5),
      lateMedianMs: percentile(costs.slice(-60), 0.5),
      lateP95Ms: percentile(costs.slice(-60), 0.95),
      lateFrameIntervalMs: percentile(intervals.slice(-60), 0.5),
      releaseMs: +up.toFixed(2),
      releaseToPaintMs: +upToPaint.toFixed(2),
    })
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
