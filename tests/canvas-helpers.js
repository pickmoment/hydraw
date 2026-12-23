import { expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export async function toolOptions(page) {
  const active = page.locator('#dock .tool.active')
  if ((await active.getAttribute('aria-expanded')) !== 'true') await active.click()
}

export async function setup(page, svg = '', offline = false) {
  if (offline) await page.context().setOffline(true)
  await page.goto(offline ? pathToFileURL('dist/Hydraw.html').href : '/')
  await page.locator('[data-action=gallery]').click()
  await page.locator('[data-action="new:0"]').click()
  if (svg) {
    await page.locator('#file').setInputFiles({
      name: 'shapes.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900">' + svg + '</svg>',
      ),
    })
    await expect(page.locator('#toast')).toContainText('가져왔어요')
  }
  const b = await page.locator('#art').boundingBox()
  const xy = (x, y) => [b.x + (x * b.width) / 1200, b.y + (y * b.height) / 900]
  const click = (x, y) => page.mouse.click(...xy(x, y))
  const drag = async (x, y, u, v) => {
    await page.mouse.move(...xy(x, y))
    await page.mouse.down()
    await page.mouse.move(...xy(u, v), { steps: 4 })
    await page.mouse.up()
  }
  const color = (i) => page.locator('#colors .swatch').nth(i).click()
  return { click, drag, color }
}
export async function save(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const d = JSON.parse(await readFile(await download.path(), 'utf8'))
  const items = new Map(d.items)
  return d.frames[d.index].layers.flatMap((l) => l.items.map((k) => items.get(k)))
}
