import { test, expect } from '@playwright/test'
import { setup, downloadText, savedProject, openProjectFile } from './canvas-helpers.js'

for (const offline of [false, true])
  test('fill only the ㅇ of 안녕 · ' + (offline ? 'offline' : 'web'), async ({ page }, info) => {
    await setup(page, '', offline)
    await page.keyboard.press('t')
    const art = page.locator('#art')
    await art.click({ position: { x: 150, y: 160 } })
    await page.locator('#text-editor').fill('안녕')
    await page.getByLabel('글자 크기').fill('100')
    await page.keyboard.press('Control+Enter')
    await expect(page.locator('#text-editor')).toHaveCount(0)
    await page.locator('#dock .tool.active').click()
    const button = (name) => page.getByRole('button', { name, exact: true })
    await button('글자별로 분리').click()
    await button('벡터로 변환').click()
    const initial = (await savedProject(page)).layers[0].items
    expect(initial).toHaveLength(2)
    const { m, d } = initial[0]
    const box = await art.boundingBox()
    // Local sample points in Noto Sans KR 700. Both strokes of ㅏ and ㄴ overlap.
    const points = [
      [30, 41],
      [30, 60],
      [70, 47],
      [84, 62],
      [23, 95],
      [64, 115],
      [107, 50],
    ]
    const taps = points.map(([x, y]) => [x + m[4], y + m[5]])
    const fill = async (i) => {
      const [x, y] = taps[i]
      await page.mouse.click(box.x + (x * box.width) / 1200, box.y + (y * box.height) / 900)
    }
    const colors = () =>
      art.evaluate(
        (c, taps) =>
          taps.map(([x, y]) => {
            const [r, g, b] = c
              .getContext('2d')
              .getImageData((x * c.width) / 1200, (y * c.height) / 900, 1, 1).data
            return r > 210 && g > 210 && b > 210
              ? 'white'
              : r > 200 && b < 190
                ? 'pink'
                : b > 180 && r < 170
                  ? 'blue'
                  : 'ink'
          }),
        taps,
      )
    const base = ['ink', 'white', 'ink', 'ink', 'ink', 'ink', 'ink']
    const ring = ['pink', ...base.slice(1)]
    await expect.poll(colors).toEqual(base)
    await page.keyboard.press('f')
    // Conversion leaves the first glyph selected. Paint by contour instead.
    await button('새로 채우기').click()
    await page.locator('#colors .swatch').nth(1).click()
    await fill(0)
    await expect.poll(colors).toEqual(ring)
    await page.keyboard.press('Control+z')
    await expect.poll(colors).toEqual(base)
    await page.keyboard.press('Control+Shift+z')
    await expect.poll(colors).toEqual(ring)
    await page.locator('#colors .swatch').nth(3).click()
    await fill(2)
    const expected = ['pink', 'white', 'blue', 'blue', 'ink', 'ink', 'ink']
    await expect.poll(colors).toEqual(expected)
    const result = await savedProject(page)
    const items = result.layers[0].items
    expect(items).toHaveLength(2)
    expect(items[0].d).toBe(d)
    expect(items[1].contourFills).toBeUndefined()
    await openProjectFile(page, result.data)
    await expect.poll(colors).toEqual(expected)
    await page.screenshot({
      path: info.outputPath('glyph.png'),
      animations: 'disabled',
      clip: { x: box.x + 124, y: box.y + 152, width: 200, height: 124 },
    })
    await page.locator('[data-action="panel:export"]').click()
    const svg = await downloadText(page, () => page.locator('[data-action=svg]').click())
    expect(svg.match(/<path /g)).toHaveLength(4)
    expect(svg).toContain('#ff929d')
    expect(svg).toContain('#73c7f4')
    // A transform selection still addresses a whole letter.
    await page.keyboard.press('v')
    await fill(0)
    await page.locator('#colors .swatch').nth(1).click()
    await expect.poll(colors).toEqual(['pink', 'white', 'pink', 'pink', 'pink', 'pink', 'ink'])
  })
