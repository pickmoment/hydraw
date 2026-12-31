import { expand } from '../src/storage/history.js'
import { expandRevision } from '../src/storage/revisions.js'
import { expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export async function toolOptions(page) {
  const active = page.locator('#dock .tool.active')
  if ((await active.getAttribute('aria-expanded')) !== 'true') await active.click()
}

export async function workspaceOptions(page) {
  await page.locator('#top .title').tap()
  await page.getByRole('button', { name: '화면 설정' }).tap()
  return page.locator('#panel')
}

export async function openGallery(page) {
  await page.locator('#top .title').click()
  await page.locator('#panel [data-action=gallery]').click()
}

export async function setup(page, svg = '', offline = false) {
  if (offline) await page.context().setOffline(true)
  await page.goto(offline ? pathToFileURL('dist/Hydraw.html').href : '/')
  await openGallery(page)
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
  return { xy, click, drag, color }
}

export async function downloadText(page, trigger) {
  const [file] = await Promise.all([page.waitForEvent('download'), trigger()])
  return readFile(await file.path(), 'utf8')
}

export function currentFrame({ records, index, renamed }) {
  const items = new Map()
  let frame
  for (let n = 0; n <= index; n++) {
    for (const pair of records[n].items) items.set(pair[0], expandRevision(pair, items))
    frame = expand(records[n].frame, frame)
  }
  if (renamed !== undefined) frame.name = renamed
  for (const layer of frame.layers) layer.items = layer.items.map((ref) => items.get(ref))
  return frame
}

export async function savedProject(page) {
  const data = JSON.parse(await downloadText(page, () => page.keyboard.press('Control+s')))
  const { layers } = currentFrame(data)
  return { data, layers }
}

export async function save(page) {
  const { layers } = await savedProject(page)
  return layers.flatMap((l) => l.items)
}

// The recovery warning hides the autosave status. Check the committed directory before reloading.
export async function expectDamageSaved(page, id) {
  const damaged = () =>
    page.evaluate(async () => {
      const read = (req) =>
        new Promise((resolve, reject) => {
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        })
      const db = await read(indexedDB.open('hydraw-studio', 1))
      try {
        const store = db.transaction('local').objectStore('local')
        return (await read(store.get('workspace'))).damaged
      } finally {
        db.close()
      }
    })
  await expect.poll(damaged).toContain(id)
}

export async function openProjectFile(page, data) {
  await page.locator('#file').setInputFiles({
    name: 'drawing.hydraw',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await page.locator('#go').click()
}
