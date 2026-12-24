import { History } from '../src/storage/history.js'
import { test, expect } from '@playwright/test'
import sharp from 'sharp'
import { readFile, stat } from 'node:fs/promises'
const action = (page, a) =>
  page
    .locator('[data-action="' + a + '"]')
    .first()
    .click()
const errors = []
test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.error(err.message)
  })
  page.on('console', (msg) => {
    if (['error', 'warning'].includes(msg.type())) console.log(msg.text().slice(0, 450))
  })
  await page.goto('/')
  await expect(page.locator('#dock .active')).toHaveText('선택', { timeout: 8000 })
  await page.evaluate(() => document.fonts.ready)
})
test.afterEach(() => expect(errors).toEqual([]))
test('desktop and mobile studio', async ({ page }, info) => {
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
    [1024, 720],
  ]) {
    await page.setViewportSize({ width: w, height: h })
    await page.waitForTimeout(550)
    await page.screenshot({ path: info.outputPath(w + '.png') })
    const box = await page.locator('#paper').boundingBox()
    expect(box.x).toBeGreaterThan(0)
    const dock = await page.locator('#dock').boundingBox()
    if (w >= 900) {
      expect(box.x).toBeGreaterThan(dock.x + dock.width)
      expect(box.x + box.width).toBeLessThan(w)
      await expect(page.locator('#panel')).toBeHidden()
      expect(box.y + box.height).toBeLessThan((await page.locator('#zoom').boundingBox()).y)
    } else expect(box.y + box.height).toBeLessThan((await page.locator('#colors').boundingBox()).y)
  }
})

async function blank(page) {
  await action(page, 'gallery')
  await action(page, 'new:0')
  await expect(page.locator('#modal')).not.toBeVisible()
}
async function xy(page, x, y) {
  const box = await page.locator('#art').boundingBox()
  return [box.x + (x * box.width) / 1200, box.y + (y * box.height) / 900]
}
async function draw(page, points) {
  await page.mouse.move(...(await xy(page, ...points[0])))
  await page.mouse.down()
  for (const p of points.slice(1)) await page.mouse.move(...(await xy(page, ...p)), { steps: 6 })
  await page.mouse.up()
}
async function pixel(page, x, y) {
  await page.waitForTimeout(250)
  return page
    .locator('#art')
    .evaluate(
      (c, [x, y]) =>
        Array.from(
          c.getContext('2d').getImageData((x * c.width) / 1200, (y * c.height) / 900, 1, 1).data,
        ),
      [x, y],
    )
}
async function snapshot(page) {
  await page.waitForSelector('#status[title*=저장됨]')
  const { records, index, renamed } = await page.evaluate(async () => {
    const read = (req) =>
      new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const db = await read(indexedDB.open('hydraw-studio', 1))
    const store = db.transaction('local').objectStore('local')
    const { active } = await read(store.get('workspace'))
    const { index, renamed } = await read(store.get(['drawing', active]))
    const records = await read(store.getAll(IDBKeyRange.bound(['frame', active], ['frame', active, []])))
    db.close()
    return { records, index, renamed }
  })
  const history = History.restore(records, index, (entries) => new Map(entries), structuredClone)
  if (renamed !== undefined) history.rename(renamed)
  return history.get()
}
test('pen, color fill, undo, redo, persistence and eraser', async ({ page }) => {
  await blank(page)
  await page.keyboard.press('p')
  await draw(page, [
    [200, 200],
    [800, 200],
    [800, 750],
    [200, 750],
    [200, 200],
  ])
  expect((await pixel(page, 200, 400))[0]).toBeLessThan(90)
  await action(page, 'tool:fill')
  await page.locator('#colors .swatch').nth(1).click()
  await page.mouse.click(...(await xy(page, 500, 425)))
  expect((await pixel(page, 500, 425))[1]).toBeLessThan(195)
  expect((await pixel(page, 95, 350))[1]).toBeGreaterThan(230)
  await action(page, 'undo')
  expect((await pixel(page, 500, 425))[1]).toBeGreaterThan(230)
  await action(page, 'redo')
  expect((await snapshot(page)).layers.find((l) => l.role === 'fill').items.length).toBe(1)
  await page.reload()
  await page.waitForSelector('#dock .active')
  expect((await pixel(page, 500, 425))[1]).toBeLessThan(195)
  await action(page, 'tool:eraser')
  await draw(page, [
    [495, 390],
    [495, 450],
  ])
  expect((await pixel(page, 495, 410))[1]).toBeGreaterThan(230)
})
test('fill reference scopes separate the boundary from the destination', async ({ page }, info) => {
  await blank(page)
  await page.keyboard.press('p')
  await draw(page, [
    [200, 200],
    [800, 200],
    [800, 750],
    [200, 750],
    [200, 200],
  ])
  await action(page, 'panel:layers')
  const layer = (name) => page.locator('.layerRow').filter({ hasText: name })
  await layer('선화').getByTitle('레이어 잠금').click()
  await layer('밑그림').getByText('밑그림').click()
  await action(page, 'panel:layers')
  await draw(page, [
    [500, 150],
    [500, 800],
  ])
  await action(page, 'panel:layers')
  await page.getByText('자동 레이어', { exact: true }).click()
  await action(page, 'tool:fill')
  await page.locator('#colors .swatch').nth(1).click()
  const fill = async () => page.mouse.click(...(await xy(page, 330, 440)))
  const scope = page.getByLabel('참조 범위')
  const configure = async (mode) => {
    await page.locator('#dock .tool.active').click()
    await scope.selectOption(mode)
    await expect(page.locator('.ref-destination')).toContainText('면 채색')
  }
  const greenAt = async (x) => (await pixel(page, x, 440))[1]
  const painted = async () => (await snapshot(page)).layers.find((l) => l.role === 'fill').items

  await page.locator('#dock .tool.active').click()
  await expect(scope).toHaveValue('all')
  await fill()
  expect(await greenAt(330)).toBeLessThan(195)
  expect(await greenAt(665)).toBeGreaterThan(230)
  await action(page, 'undo')
  await configure('current')
  await fill()
  await expect(page.locator('#toast')).toContainText('비어 있어요')
  expect(await painted()).toHaveLength(0)
  await configure('ink')
  await fill()
  expect(await greenAt(665)).toBeLessThan(195)
  expect(await painted()).toHaveLength(1)
  await page.locator('#colors .swatch').nth(3).click()
  await fill()
  expect(await painted()).toHaveLength(1)
  await action(page, 'undo')
  await action(page, 'undo')
  await page.locator('#colors .swatch').nth(1).click()

  await configure('custom')
  await fill()
  await expect(page.locator('#toast')).toContainText('하나 이상')
  expect(await painted()).toHaveLength(0)
  await page.locator('#dock .tool.active').click()
  await page.getByRole('checkbox', { name: '선화' }).check()
  await page.getByRole('checkbox', { name: '밑그림' }).check()
  await expect(page.locator('#panel')).toContainText('2개의 선')
  await page.locator('#panel').screenshot({ path: info.outputPath('fill-reference.png') })
  await fill()
  expect(await greenAt(330)).toBeLessThan(195)
  expect(await greenAt(665)).toBeGreaterThan(230)
  await page.locator('#dock .tool.active').click()
  await page.getByRole('checkbox', { name: '밑그림' }).uncheck()
  await fill()
  expect(await greenAt(665)).toBeLessThan(195)
  const doc = await snapshot(page)
  expect(doc.layers.find((l) => l.role === 'ink').items).toHaveLength(1)
  expect(doc.layers.find((l) => l.role === 'base').items).toHaveLength(1)
  expect(await painted()).toHaveLength(2)
})

test('current reference tracks the manually selected layer and respects its lock', async ({ page }) => {
  await blank(page)
  await page.keyboard.press('p')
  await draw(page, [
    [200, 200],
    [800, 200],
    [800, 750],
    [200, 750],
    [200, 200],
  ])
  await action(page, 'tool:fill')
  await action(page, 'panel:layers')
  const ink = page.locator('.layerRow').filter({ hasText: '선화' })
  await ink.getByText('선화').click()
  await page.locator('#dock .tool.active').click()
  await page.getByLabel('참조 범위').selectOption('current')
  await expect(page.locator('.ref-destination')).toContainText('선화')
  await page.locator('#colors .swatch').nth(1).click()
  await page.mouse.click(...(await xy(page, 320, 380)))
  const doc = await snapshot(page)
  expect(doc.layers.find((l) => l.role === 'ink').items).toHaveLength(2)
  expect(doc.layers.find((l) => l.role === 'fill').items).toHaveLength(0)
  await action(page, 'undo')
  await action(page, 'panel:layers')
  await ink.getByTitle('레이어 잠금').click()
  await action(page, 'panel:layers')
  await page.mouse.click(...(await xy(page, 320, 380)))
  await expect(page.locator('#toast')).toContainText('잠금')
  expect((await snapshot(page)).layers.find((l) => l.role === 'ink').items).toHaveLength(1)
})
test('blob stops exterior paint and a pen can divide its interior', async ({ page }) => {
  await blank(page)
  await action(page, 'tool:blob')
  await draw(page, [
    [500, 450],
    [660, 450],
  ])
  await action(page, 'tool:pen')
  await draw(page, [
    [160, 120],
    [900, 120],
    [900, 800],
    [160, 800],
    [160, 120],
  ])
  await action(page, 'tool:fill')
  await page.locator('#colors .swatch').nth(1).click()
  await page.mouse.click(...(await xy(page, 250, 420)))
  expect((await pixel(page, 250, 420))[1]).toBeLessThan(190)
  expect((await pixel(page, 500, 450))[1]).toBeGreaterThan(205)
  await action(page, 'undo')
  await action(page, 'tool:pen')
  await page.locator('#colors .swatch').first().click()
  await draw(page, [
    [500, 220],
    [500, 680],
  ])
  await action(page, 'tool:fill')
  await page.locator('#colors .swatch').nth(1).click()
  await page.mouse.click(...(await xy(page, 420, 450)))
  expect((await pixel(page, 420, 450))[1]).toBeLessThan(190)
  expect((await pixel(page, 580, 450))[1]).toBeGreaterThan(205)
  expect((await pixel(page, 250, 450))[1]).toBeGreaterThan(235)
  expect((await snapshot(page)).layers[1].items[0].balls).toHaveLength(1)
})

test('blob mask uses the fused silhouette, excluding holes and disconnected islands', async ({
  page,
}) => {
  await blank(page)
  await action(page, 'tool:blob')
  await draw(page, [
    [350, 450],
    [520, 450],
  ])
  await draw(page, [
    [550, 450],
    [720, 450],
  ])
  await draw(page, [
    [950, 450],
    [1020, 450],
  ])
  await page.locator('#dock .tool.active').click()
  await page.getByText('깎기', { exact: true }).click()
  await draw(page, [
    [350, 450],
    [405, 450],
  ])
  await action(page, 'tool:fill')
  await page.locator('#dock .tool.active').click()
  await page.getByLabel('참조 범위').selectOption('custom')
  await page.getByRole('checkbox', { name: '면 채색' }).check()
  await page.locator('#colors .swatch').nth(1).click()
  await page.mouse.click(...(await xy(page, 260, 450)))
  expect((await pixel(page, 590, 450))[1]).toBeLessThan(190)
  expect((await pixel(page, 350, 450))[1]).toBeGreaterThan(235)
  expect((await pixel(page, 950, 450))[1]).toBeGreaterThan(205)
  await page.mouse.click(...(await xy(page, 350, 450)))
  expect((await pixel(page, 350, 450))[1]).toBeLessThan(190)
  expect((await snapshot(page)).layers[1].items[0].balls).toHaveLength(4)
})

test('blob recoloring keeps the original editable and follows the reference scope', async ({ page }) => {
  await blank(page)
  await action(page, 'tool:blob')
  await draw(page, [
    [310, 400],
    [440, 400],
  ])
  const original = (await snapshot(page)).layers[1].items[0]
  await action(page, 'tool:fill')
  await page.locator('#colors .swatch').nth(1).click()
  await page.mouse.click(...(await xy(page, 310, 400)))
  const items = (await snapshot(page)).layers[1].items
  expect(items).toHaveLength(1)
  expect(items[0].id).toBe(original.id)
  expect(items[0].balls).toEqual(original.balls)
  expect(items[0].fill).not.toBe(original.fill)
  await action(page, 'undo')
  await action(page, 'tool:transform')
  await draw(page, [
    [310, 400],
    [560, 400],
  ])
  await action(page, 'tool:fill')
  await page.locator('#dock .tool.active').click()
  await page.getByLabel('참조 범위').selectOption('ink')
  await page.mouse.click(...(await xy(page, 560, 400)))
  expect((await snapshot(page)).layers[1].items[0].fill).toBe(original.fill)
  await page.locator('#dock .tool.active').click()
  await page.getByLabel('참조 범위').selectOption('custom')
  await page.getByRole('checkbox', { name: '면 채색' }).check()
  await action(page, 'panel:layers')
  await page.locator('.layerRow').filter({ hasText: '면 채색' }).getByTitle('레이어 잠금').click()
  await page.getByText('선화', { exact: true }).click()
  await action(page, 'panel:layers')
  await page.mouse.click(...(await xy(page, 560, 400)))
  const doc = await snapshot(page)
  expect(doc.layers[1].items[0].fill).toBe(original.fill)
  expect(doc.layers[2].items).toHaveLength(1)
  expect((await pixel(page, 560, 400))[1]).toBeLessThan(190)
  expect((await pixel(page, 310, 400))[1]).toBeGreaterThan(235)
})

test('blobs, node editing, layers, boards and symmetry', async ({ page }, info) => {
  await blank(page)
  await action(page, 'tool:blob')
  await draw(page, [
    [400, 400],
    [540, 400],
  ])
  await draw(page, [
    [600, 400],
    [750, 400],
  ])
  expect((await snapshot(page)).layers[1].items[0].balls.length).toBe(2)
  await action(page, 'tool:transform')
  await page.mouse.click(...(await xy(page, 400, 400)))
  await page.locator('#dock .tool.active').click()
  await page.getByRole('button', { name: '덩어리', exact: true }).click()
  await draw(page, [
    [400, 400],
    [350, 450],
  ])
  const o = (await snapshot(page)).layers[1].items[0]
  expect(o.balls[0].x).toBeCloseTo(350, -1)
  await page.getByRole('button', { name: '노드 편집', exact: true }).click()
  const handles = page.locator('#overlay circle')
  expect(await handles.count()).toBeGreaterThanOrEqual(4)
  const pos = await handles.first().boundingBox()
  await page.mouse.move(pos.x + 4, pos.y + 4)
  await page.mouse.down()
  await page.mouse.move(pos.x - 28, pos.y - 27, { steps: 5 })
  await page.mouse.up()
  expect((await snapshot(page)).layers[1].items[0].balls).toBeUndefined()
  await action(page, 'panel:layers')
  await page.getByRole('button', { name: '새 레이어' }).click()
  await page.getByLabel('혼합 모드').selectOption('multiply')
  expect((await snapshot(page)).layers.some((l) => l.blend === 'multiply')).toBeTruthy()
  await action(page, 'panel:board')
  await page.getByText('크라프트지', { exact: true }).click()
  await page.getByRole('slider', { name: '결 크기' }).press('ArrowRight')
  expect((await snapshot(page)).board).toMatchObject({ kind: 'kraft', scale: 1.01 })
  await page.screenshot({ path: info.outputPath('board.png') })
  await action(page, 'panel:sym')
  await page.locator('#panel').getByText('켬', { exact: true }).click()
  const divisions = page.getByRole('slider', { name: '분할 수' })
  for (let j = 0; j < 4; j++) await divisions.press('ArrowRight')
  await action(page, 'tool:pen')
  await draw(page, [
    [390, 360],
    [430, 380],
  ])
  expect((await snapshot(page)).layers.flatMap((l) => l.items).filter((i) => i.points)).toHaveLength(6)
})
test('templates, PNG, editable SVG, project round trip and video preview', async ({ page }, info) => {
  await action(page, 'gallery')
  await page.screenshot({ path: info.outputPath('gallery.png') })
  await action(page, 'new:2')
  const exportFile = async (k) => {
    await action(page, 'panel:export')
    const [d] = await Promise.all([page.waitForEvent('download'), action(page, k)])
    return d
  }
  const png = await exportFile('png')
  expect(png.suggestedFilename()).toContain('png')
  expect(await sharp(await png.path()).metadata()).toMatchObject({ width: 2400, height: 1800 })
  const svg = await exportFile('svg')
  const file = await exportFile('save')
  const session = JSON.parse(await readFile(await file.path(), 'utf8'))
  expect(session.frames.map((f) => f.name)).toEqual(['상자 속 고양이'])
  await page.locator('#file').setInputFiles({
    name: 'test.svg',
    mimeType: 'image/svg+xml',
    buffer: await (await import('node:fs/promises')).readFile(await svg.path()),
  })
  await expect(page.locator('#toast')).toContainText('새 레이어')
  expect((await snapshot(page)).layers.at(-1).items.length).toBeGreaterThan(5)
  await page.locator('#file').setInputFiles({
    name: 'test.hydraw',
    mimeType: 'application/json',
    buffer: await (await import('node:fs/promises')).readFile(await file.path()),
  })
  await page.locator('#go').click()
  await action(page, 'movie')
  await expect(page.locator('#movie')).toBeVisible()
  const [video] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#movie-export').click(),
  ])
  expect(video.suggestedFilename()).toMatch(/webm$/)
  expect((await stat(await video.path())).size).toBeGreaterThan(2000)
  await page.locator('#movie-close').click()
})

test('custom palette, clipped paint, brush editing and pressure', async ({ page }) => {
  await blank(page)
  await action(page, 'tool:blob')
  await draw(page, [
    [600, 450],
    [700, 450],
  ])
  await action(page, 'tool:pen')
  await action(page, 'panel:color')
  await page.locator('#hex').fill('#DD2244')
  await page.locator('#hex').press('Tab')
  await page.getByTitle('색상 교체 4').click()
  await page.getByRole('button', { name: '팔레트 관리' }).click()
  await page.getByLabel('팔레트 이름').fill('내 색')
  await page.getByRole('button', { name: '현재 팔레트 저장' }).click()
  await page.locator('#modal').getByTitle('닫기').click()
  await action(page, 'panel:layers')
  await page.getByTitle('아래 레이어에 클리핑').click()
  await action(page, 'panel:layers')
  await draw(page, [
    [200, 450],
    [860, 450],
  ])
  expect((await pixel(page, 600, 450))[1]).toBeLessThan(80)
  expect((await pixel(page, 330, 450))[1]).toBeGreaterThan(230)
  await page.locator('#dock .tool.active').click()
  await page.getByText('붓펜', { exact: true }).click()
  await page.getByLabel('굵기', { exact: true }).press('End')
  const session = await snapshot(page)
  expect(session.palette[3]).toBe('#DD2244')
  expect(session.layers.at(-1).items[0]).toMatchObject({ size: 12, tip: 'round' })
  await page.locator('#dock .tool.active').click()
  const cdp = await page.context().newCDPSession(page)
  const [x, y] = await xy(page, 600, 450)
  for (const [type, force, offset] of [
    ['mousePressed', 0.22, 0],
    ['mouseMoved', 0.78, 25],
    ['mouseReleased', 0, 25],
  ]) {
    await cdp.send('Input.dispatchMouseEvent', {
      type,
      x: x + offset,
      y,
      button: 'left',
      buttons: force ? 1 : 0,
      clickCount: 1,
      pointerType: 'pen',
      force,
      tiltX: 22,
      tiltY: -16,
    })
  }
  const stroke = (await snapshot(page)).layers.at(-1).items.at(-1)
  expect(stroke).toMatchObject({ size: 180, tip: 'taper' })
  const pts = stroke.points
  expect(pts[0].p).toBeCloseTo(0.22, 1)
  expect(pts.at(-1).p).toBeCloseTo(0.78, 1)
  expect(pts.at(-1).tiltX).toBe(22)
})
test('color cat line art without flooding background', async ({ page }) => {
  await action(page, 'gallery')
  await action(page, 'new:2')
  await action(page, 'tool:fill')
  await page.locator('#colors .swatch').nth(2).click()
  await page.mouse.click(...(await xy(page, 570, 310)))
  expect((await pixel(page, 570, 310))[0]).toBeLessThan(210)
  expect((await pixel(page, 75, 400))[0]).toBeGreaterThan(220)
})
test('standalone bundle works offline', async ({ page }) => {
  const url = new URL('../dist/Hydraw.html', import.meta.url)
  await page.context().setOffline(true)
  await page.goto(url.href)
  await expect(page.locator('#dock .active')).toHaveText('선택')
  await blank(page)
  await page.keyboard.press('p')
  await draw(page, [
    [200, 230],
    [400, 230],
  ])
  expect((await pixel(page, 320, 230))[0]).toBeLessThan(85)
  await page.reload()
  await expect(page.locator('#dock .active')).toHaveText('선택')
  expect((await pixel(page, 320, 230))[0]).toBeLessThan(85)
  await action(page, 'movie')
  await expect(page.locator('#movie')).toBeVisible()
})

test('shortcut preferences, blob separation, node editing and sound', async ({ page }) => {
  await blank(page)
  await action(page, 'help')
  await action(page, 'keys')
  await page.locator('[name=blob]').fill('A')
  await page.getByText('적용', { exact: true }).click()
  await page.reload()
  await page.waitForSelector('#dock .active')
  await page.keyboard.press('a')
  await expect(page.locator('#dock .tool.active')).toHaveText('도형 브러시')
  await draw(page, [
    [400, 400],
    [530, 400],
  ])
  await draw(page, [
    [600, 400],
    [720, 400],
  ])
  await action(page, 'tool:transform')
  await page.mouse.click(...(await xy(page, 400, 400)))
  await page.locator('#dock .tool.active').click()
  await page.getByText('덩어리', { exact: true }).click()
  await page.getByText('개별 도형으로 분리', { exact: true }).click()
  expect((await snapshot(page)).layers[1].items.length).toBe(2)
  await page.getByText('노드 편집', { exact: true }).click()
  await expect(page.locator('#overlay [data-handle=node]')).toHaveCount(4)
  await page.getByLabel('모든 손잡이 표시').check()
  await expect(page.locator('#overlay [data-handle=tangent]')).toHaveCount(8)
  await action(page, 'panel:sound')
  await page.getByText('소리 켜기', { exact: true }).click()
  await action(page, 'tool:pen')
  await draw(page, [
    [400, 305],
    [510, 319],
  ])
  await expect(page.locator('#utility .i').first()).toBeVisible()
})
test('gesture cancels tentative pen, zooms and pans', async ({ page }) => {
  await blank(page)
  await page.keyboard.press('p')
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  const [x, y] = await xy(page, 600, 450)
  const touch = (type, offsets) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: offsets.map((dx, id) => ({ x: x + dx, y, id })),
    })
  const start = await page.locator('#paper').boundingBox()
  await touch('touchStart', [-60])
  await touch('touchStart', [-60, 60])
  await touch('touchMove', [-100, 140])
  await touch('touchEnd', [])
  const end = await page.locator('#paper').boundingBox()
  expect(end.width).toBeGreaterThan(start.width * 1.5)
  expect((await snapshot(page)).layers.flatMap((l) => l.items)).toHaveLength(0)
  await action(page, 'fit')
  expect((await page.locator('#paper').boundingBox()).width).toBeCloseTo(start.width, 0)
})

test('continuous pen input on the example drawing', async ({ page }) => {
  await page.keyboard.press('p')
  await page.waitForTimeout(450)
  await page.mouse.move(...(await xy(page, 80, 70)))
  await page.mouse.down()
  const fps = await page.evaluate(async () => {
    const rect = document.querySelector('#art').getBoundingClientRect()
    const frame = () => new Promise(requestAnimationFrame)
    let first, last
    for (let j = 0; j <= 100; j++) {
      const now = await frame()
      if (j === 10) first = now
      last = now
      document.querySelector('#stage').dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 1,
          pointerType: 'mouse',
          buttons: 1,
          clientX: rect.x + (rect.width * (80 + j * 10)) / 1200,
          clientY: rect.y + (rect.height * (70 + Math.sin(j * 0.24) * 32)) / 900,
        }),
      )
    }
    return 90000 / (last - first)
  })
  await page.mouse.up()
  console.log('Example drawing, headless Chrome, active stroke RAF average', fps.toFixed(1))
  expect((await snapshot(page)).layers.at(-1).items[0].points.length).toBeGreaterThan(90)
})

test.describe('custom canvas dimensions', () => {
  async function enterSize(page, width, height) {
    await page.locator('#canvasWidth').fill(String(width))
    await page.locator('#canvasHeight').fill(String(height))
  }

  async function expectSize(page, width, height) {
    await expect(page.locator('#overlay')).toHaveAttribute('viewBox', `0 0 ${width} ${height}`)
    const box = await page.locator('#art').boundingBox()
    expect(box.width / box.height).toBeCloseTo(width / height, 2)
  }

  async function createCanvas(page, width, height, template = 0) {
    await action(page, 'gallery')
    await enterSize(page, width, height)
    await action(page, 'new:' + template)
    await expect(page.locator('#modal')).toBeHidden()
    await expectSize(page, width, height)
  }

  test('gallery rejects missing, fractional and out-of-range dimensions and accepts the limits', async ({
    page,
  }) => {
    await action(page, 'gallery')
    await expect(page.locator('#canvasWidth')).toHaveValue('1200')
    await expect(page.locator('#canvasHeight')).toHaveValue('900')
    const create = page.locator('[data-action="new:0"]')
    for (const [width, height] of [
      ['', 900],
      [1200, 0],
      [640.5, 480],
      [320, 4097],
    ]) {
      await enterSize(page, width, height)
      if (await create.isEnabled()) await create.click()
      await expect(page.locator('#modal')).toBeVisible()
      await expect(page.locator('#overlay')).toHaveAttribute('viewBox', '0 0 1200 900')
    }
    await enterSize(page, 1, 4096)
    await create.click()
    await expect(page.locator('#modal')).toBeHidden()
    await expect(page.locator('#overlay')).toHaveAttribute('viewBox', '0 0 1 4096')
  })

  test('drawing and filling on a portrait canvas survive centered resize, undo, redo and reload', async ({
    page,
  }) => {
    await createCanvas(page, 480, 720)
    await page.keyboard.press('p')
    // xy, draw and pixel use a normalized 1200 × 900 grid regardless of document size.
    await draw(page, [
      [300, 225],
      [900, 225],
      [900, 675],
      [300, 675],
      [300, 225],
    ])
    await action(page, 'tool:fill')
    await page.locator('#colors .swatch').nth(1).click()
    await page.mouse.click(...(await xy(page, 600, 450)))
    const original = async () => {
      await expectSize(page, 480, 720)
      expect((await pixel(page, 300, 450))[0]).toBeLessThan(90)
      expect((await pixel(page, 360, 450))[1]).toBeLessThan(195)
      expect((await pixel(page, 150, 450))[1]).toBeGreaterThan(230)
    }
    const resized = async () => {
      await expectSize(page, 900, 540)
      // The 0.75× uniform fit adds 270 px on either side. The rectangle now
      // spans 360–540 px horizontally, or 480–720 in the normalized grid.
      expect((await pixel(page, 480, 450))[0]).toBeLessThan(90)
      expect((await pixel(page, 720, 450))[0]).toBeLessThan(90)
      expect((await pixel(page, 600, 225))[0]).toBeLessThan(90)
      expect((await pixel(page, 600, 450))[1]).toBeLessThan(195)
      expect((await pixel(page, 360, 450))[1]).toBeGreaterThan(230)
    }
    await original()
    await action(page, 'panel:file')
    await action(page, 'resize')
    await expect(page.locator('#canvasWidth')).toHaveValue('480')
    await expect(page.locator('#canvasHeight')).toHaveValue('720')
    await enterSize(page, 900, 540)
    await action(page, 'applySize')
    await expect(page.locator('#modal')).toBeHidden()
    await resized()
    await action(page, 'undo')
    await original()
    await action(page, 'redo')
    await resized()
    await page.waitForSelector('#status[title*=저장됨]')
    await page.reload()
    await expect(page.locator('#dock .active')).toBeVisible()
    await resized()
  })

  test('custom template exports use the exact document pixels for PNG and SVG', async ({ page }) => {
    const width = 607,
      height = 961
    await createCanvas(page, width, height, 2)
    const download = async (format) => {
      await action(page, 'panel:export')
      if (format === 'png') await expect(page.locator('#scale')).toHaveValue('1')
      const [file] = await Promise.all([page.waitForEvent('download'), action(page, format)])
      return file.path()
    }
    const png = await download('png')
    expect(await sharp(png).metadata()).toMatchObject({ format: 'png', width, height })
    const svg = await readFile(await download('svg'), 'utf8')
    const geometry = await page.evaluate((text) => {
      const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement
      const background = root.querySelector(':scope > rect')
      return {
        width: root.width.baseVal.value,
        height: root.height.baseVal.value,
        viewBox: root.getAttribute('viewBox'),
        background: [background.width.baseVal.value, background.height.baseVal.value],
        paths: root.querySelectorAll('path').length,
      }
    }, svg)
    expect(geometry).toMatchObject({
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      background: [width, height],
    })
    expect(geometry.paths).toBeGreaterThan(5)
  })

  test('mobile presets, aspect lock, swap and cancel resize', async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await action(page, 'gallery')
    await page.locator('#sizePreset').selectOption({ label: '풀 HD · 1920 × 1080' })
    await page.locator('#swapSize').click()
    await page.locator('#lockSize').check()
    await page.locator('#canvasWidth').fill('540')
    await expect(page.locator('#canvasHeight')).toHaveValue('960')
    await page.screenshot({ path: info.outputPath('mobile-size.png') })
    await action(page, 'new:1')
    await expectSize(page, 540, 960)
    await action(page, 'panel:file')
    await action(page, 'resize')
    await page.locator('#swapSize').click()
    await page.screenshot({ path: info.outputPath('mobile-resize.png') })
    await page.locator('#modal .heading button').click()
    await expectSize(page, 540, 960)
    await action(page, 'movie')
    await expect(page.locator('#movie')).toHaveAttribute('width', '338')
    await expect(page.locator('#movie')).toHaveAttribute('height', '600')
  })

  test('canvas-only crop preserves editable blobs beyond the new edges', async ({ page }, info) => {
    await createCanvas(page, 800, 600)
    await action(page, 'tool:blob')
    await draw(page, [
      [240, 450],
      [300, 450],
    ])
    const resize = async (width) => {
      await action(page, 'resize:header')
      await enterSize(page, width, 600)
      await page.locator('#resizeMode').selectOption('canvas')
      await action(page, 'applySize')
      await expectSize(page, width, 600)
    }
    await resize(200)
    expect((await snapshot(page)).layers[1].items[0].balls[0].x).toBeCloseTo(-140, 0)
    await resize(800)
    expect((await pixel(page, 240, 450))[0]).toBeLessThan(210)
    await draw(page, [
      [320, 450],
      [380, 450],
    ])
    expect((await snapshot(page)).layers[1].items[0].balls).toHaveLength(2)
    await action(page, 'resize:header')
    await enterSize(page, 850, 1100)
    await page.screenshot({ path: info.outputPath('resize.png') })
  })
})
