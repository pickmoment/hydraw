// node research/image-check.mjs — builds a portable copy and tests it in Chrome.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'
import { chromium } from '@playwright/test'
import paper from 'paper'
import { sharedEdges } from './image-edges.js'
import { dividerEdges } from '../src/geometry/dividers.js'
import { flood } from '../src/geometry/fill.js'
import { notices } from '../build/notices.mjs'
import { setup, openProjectFile, savedProject } from '../tests/canvas-helpers.js'
import { existsSync } from 'node:fs'

paper.setup([100, 100])
function check(rows) {
  const width = rows[0].length,
    height = rows.length
  const labels = rows.join('').split('').map(Number)
  const dividers = sharedEdges(labels, width, height, 2)
  const w = width + 4,
    h = height + 4
  const edges = dividerEdges(dividers, w, h, 0)
  let checked = 0
  labels.forEach((label, i) => {
    if (!label) return
    const area = flood(null, w, h, (Math.floor(i / width) + 2) * w + (i % width) + 2, edges)
    assert.ok(area)
    // Every fixture labels each connected area with its own digit.
    assert.equal(area.size, labels.filter((n) => n === label).length)
    labels.forEach((n, j) =>
      assert.equal(area.region[(Math.floor(j / width) + 2) * w + (j % width) + 2], Number(n === label)),
    )
    checked++
  })
  return checked
}
const checks = [
  ['111222', '111222', '111333', '111333'],
  ['11111', '10001', '10201', '10001', '11111'],
  ['1000', '0200', '0030', '0004'],
  ['1112', '1122', '1222', '2222'],
  ['111111', '222222', '333333'],
].map(check)
console.log(
  'Fill probes',
  checks,
  checks.reduce((a, b) => a + b),
)

const { output } = await build({
  mode: 'offline',
  logLevel: 'warn',
  build: { rolldownOptions: { input: 'research/image-lab.js' } },
})
const entry = output.find((f) => f.isEntry)
assert.equal(output.length, 1)
const source = await readFile('research/image-lab.html', 'utf8')
const html = source.replace(
  /<script type="module" src="\.\/image-lab\.js"><\/script>/,
  () =>
    '<script type="module">' +
    entry.code.replaceAll('</script', '<\\/script') +
    '</script>\n<!--' +
    notices.replaceAll('--', '—') +
    '-->',
)
assert.notEqual(html, source)
const file = 'dist/Hydraw-Image-Lab.html'
await mkdir('dist', { recursive: true })
await writeFile(file, html)
console.log('Offline page', file)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 950 }, hasTouch: true })
  await page.context().setOffline(true)
  page.setDefaultTimeout(4500)
  const errors = []
  page.on('pageerror', (err) => {
    errors.push(err)
    console.log(err)
  })
  await page.goto(pathToFileURL(file).href)
  const text = (id) => page.locator('#' + id).innerText()
  const click = (selector) => page.locator(selector).click()
  const save = async () => {
    const download = page.waitForEvent('download')
    await click('#save')
    const data = JSON.parse(await readFile(await (await download).path(), 'utf8'))
    assert.equal(data.version, 2)
    return data.records[0]
  }
  await page.locator('#styles button').first().waitFor()
  console.log(await text('info'))
  await page.screenshot({ path: 'dist/lab-desktop.png' })
  assert.equal(await page.locator('#styles button').count(), 12)
  await click('#apply')
  await click('[data-scope=color]')
  async function sail(aim = false) {
    const box = await page.locator('#paper').boundingBox()
    return {
      x: Math.round(box.x + (box.width * 186) / 588),
      y: Math.round(box.y + (box.height * 265) / 396) + (aim ? 56 : 0),
    }
  }
  const tap = async () => {
    const { x, y } = await sail()
    await page.touchscreen.tap(x, y)
  }
  await tap()
  console.log('Same color', await text('choice'))
  assert.equal(await text('choice'), '4개 선택')
  await click('#clear')
  await click('[data-scope=face]')
  await tap()
  assert.equal(await text('choice'), '1개 선택')
  await click('#apply')
  const record = await save()
  assert.equal(record.frame.look, 'storybook')
  assert.equal(record.items.filter(([, i]) => i.look === 'print').length, 1)
  await click('#undo')
  assert.ok((await save()).items.every(([, i]) => !i.look))
  await click('[data-mode=sketch]')
  await tap()
  assert.match(await text('status'), /1곳/)
  const sketch = await save()
  assert.equal(sketch.items.length, 0)
  assert.ok(sketch.frame.layers[0].dividers.length)
  await page.screenshot({ path: 'dist/lab-sketch.png' })
  if (existsSync('dist/Hydraw.html')) {
    const app = await browser.newPage({ viewport: { width: 1360, height: 900 } })
    await setup(app, '', true)
    for (const saved of [record, sketch]) {
      await openProjectFile(app, { version: 2, index: 0, records: [saved] })
      const { layers, data } = await savedProject(app)
      assert.deepEqual(layers[0].dividers, saved.frame.layers[0].dividers)
      assert.deepEqual(
        layers[0].items,
        saved.items.map(([, item]) => item),
      )
      assert.equal(data.records[0].frame.look, saved.frame.look)
    }
    const box = await app.locator('#art').boundingBox()
    await app.keyboard.press('f')
    await app.mouse.click(box.x + (box.width * 186) / 588, box.y + (box.height * 265) / 396)
    const { layers } = await savedProject(app)
    assert.equal(layers.flatMap((layer) => layer.items).length, 1)
    console.log('Offline editor opened and saved both projects and filled the sail')
    await app.close()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await click('[data-mode=style]')
  await click('[data-scope=face]')
  await click('#offset')
  await page.evaluate(() => scrollTo(0, 0))
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const p = { ...(await sail(true)), id: 1 }
  await touch('touchStart', p)
  await page.locator('#bubble').waitFor()
  const tip = await page.locator('#tip').boundingBox()
  assert.ok(Math.abs(tip.y + tip.height / 2 - p.y + 56) < 2)
  await page.screenshot({ path: 'dist/lab-mobile.png' })
  await touch('touchEnd')
  assert.equal(await text('choice'), '1개 선택')
  await touch('touchStart', p)
  await touch('touchStart', p, { ...p, x: p.x + 65, id: 2 })
  await touch('touchEnd')
  assert.equal(await text('choice'), '1개 선택')
  await touch('touchStart', p)
  await touch('touchCancel')
  assert.equal(await page.locator('#bubble').isVisible(), false)
  await click('[data-mode=cursor]')
  for (const name of ['펜', '밑그림', '채우기', '붓결', '지우개']) {
    await page.getByRole('button', { name, exact: true }).and(page.locator('#tools button')).click()
    await page.evaluate(() => scrollTo(0, 0))
    const pt = await sail(true)
    await touch('touchStart', pt)
    assert.ok((await text('bubble')).includes(name))
    await touch('touchEnd')
    assert.equal(await page.locator('#bubble').isVisible(), false)
  }
  await click('#locked')
  await page.selectOption('#position', 'fixed')
  await page.evaluate(() => scrollTo(0, 0))
  await touch('touchStart', await sail(true))
  assert.match(await text('bubble'), /잠겨/)
  const area = await page.locator('#area').boundingBox()
  const fixed = await page.locator('#bubble').boundingBox()
  assert.ok(Math.abs(fixed.y - area.y - 4) < 1)
  await page.screenshot({ path: 'dist/lab-cursor.png' })
  await touch('touchEnd')
  await click('[data-mode=style]')
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  const before = await text('info')
  await page.locator('#file').setInputFiles('public/preview.png')
  await page.waitForFunction((t) => document.getElementById('info').textContent !== t, before, {
    timeout: 3000,
  })
  console.log('Imported image', await text('info'))
  assert.deepEqual(errors, [])
  console.log('OK')
} finally {
  await browser.close()
}
