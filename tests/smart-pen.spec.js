import { test, expect } from '@playwright/test'
import { setup, save, toolOptions } from './canvas-helpers.js'
import { readFile } from 'node:fs/promises'
import { editablePath } from '../src/geometry/curves.js'
const btn = (page, name) => page.getByRole('button', { name, exact: true })
const pick = (page, name) => btn(page, name).click()
const slider = (page, name) => page.getByRole('slider', { name, exact: true })
async function svg(page) {
  await page.locator('[data-action="panel:export"]').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action=svg]').click(),
  ])
  return readFile(await download.path(), 'utf8')
}

test('the pen cursor shows the dot it will paint at the current canvas zoom', async ({ page }, info) => {
  await setup(page)
  await page.keyboard.press('p')
  const canvas = page.locator('#art')
  const cursor = page.locator('#pen-cursor')
  const ink = cursor.locator('.pen-cursor-ink')
  const penIcon = cursor.locator('.pen-cursor-pointer')
  const label = cursor.locator('.pen-cursor-label')
  async function hover(column = 0.55, row = 0.4) {
    const art = await canvas.boundingBox()
    const x = art.x + art.width * column
    const y = art.y + art.height * row
    await page.mouse.move(x, y)
    return { x, y, zoom: art.width / 1200 }
  }

  const start = await hover(0.4, 0.3)
  await expect(label).toBeVisible()
  await expect(penIcon).toBeVisible()
  await expect(canvas).toHaveCSS('cursor', 'none')
  await expect(label.locator('strong')).toHaveText('기본 펜')
  await expect(label.locator('small')).toHaveText('12 px')
  const beforeDrag = await penIcon.boundingBox()
  await page.mouse.down()
  await expect(penIcon).toBeVisible()
  await expect(canvas).toHaveCSS('cursor', 'none')
  await expect(ink).toBeHidden()
  await expect(label).toBeHidden()
  expect(await penIcon.boundingBox()).toEqual(beforeDrag)
  await page.mouse.move(start.x + 30, start.y + 12, { steps: 4 })
  await expect(penIcon).toBeVisible()
  await expect(ink).toBeHidden()
  const duringDrag = await penIcon.boundingBox()
  expect(duringDrag.x - beforeDrag.x).toBeCloseTo(30)
  expect(duringDrag.y - beforeDrag.y).toBeCloseTo(12)
  await page.mouse.up()
  await expect(label).toBeVisible()
  await expect(ink).toBeVisible()
  expect(await penIcon.boundingBox()).toEqual(duringDrag)

  const swatch = page.locator('#colors .swatch').nth(1)
  const color = await swatch.getAttribute('title')
  await swatch.focus()
  await page.keyboard.press('Enter')
  await expect(ink).toHaveAttribute('fill', color)
  await page.locator('#dock .tool.active').click()
  await pick(page, '캘리그래피')
  await slider(page, '굵기').press('ArrowRight')
  await slider(page, '굵기').blur()
  await page.locator('.pen-properties summary').click()
  const opacitySlider = slider(page, '불투명도')
  await opacitySlider.press('PageDown')
  const opacity = Number(await opacitySlider.inputValue()) / 100
  expect(opacity).toBeLessThan(1)
  await opacitySlider.blur()
  await page.locator('#panel').getByTitle('닫기').click()
  await page.locator('[data-action=plus]').click()
  const { x, y, zoom } = await hover()
  await expect(label.locator('strong')).toHaveText('캘리그래피')
  await expect(label.locator('small')).toHaveText('27 px')
  await expect(ink).toHaveAttribute('fill', color)
  await expect(ink).toHaveAttribute('fill-opacity', String(opacity))
  const screen = await ink.evaluate((el) => {
    const { x, y, width, height } = el.getBBox()
    const matrix = el.getScreenCTM()
    const center = new DOMPoint(x + width / 2, y + height / 2).matrixTransform(matrix)
    return {
      x: center.x,
      y: center.y,
      width: width * matrix.a,
      height: height * matrix.d,
      zoom: matrix.a,
    }
  })
  expect(screen.zoom).toBeCloseTo(zoom)
  expect(Math.abs(screen.x - x)).toBeLessThan(1)
  expect(Math.abs(screen.y - y)).toBeLessThan(1)
  const pointerBox = await penIcon.boundingBox()
  expect(pointerBox.x).toBeGreaterThan(screen.x + screen.width / 2)
  expect(pointerBox.y + pointerBox.height).toBeLessThan(screen.y - screen.height / 2)
  const preview = editablePath(await ink.getAttribute('d'))[0].nodes
  await page.screenshot({ path: info.outputPath('pen-cursor.png') })
  await page.mouse.click(x, y)
  const dot = (await save(page)).at(-1)
  expect(dot).toMatchObject({ tip: 'flat', size: 27, fill: color, opacity })
  const rendered = editablePath(dot.d)[0].nodes
  const [point] = dot.points
  expect(rendered).toHaveLength(preview.length)
  for (const [index, node] of rendered.entries()) {
    expect(node.x - point.x).toBeCloseTo(preview[index].x, 2)
    expect(node.y - point.y).toBeCloseTo(preview[index].y, 2)
  }

  await page.locator('#dock .tool.active').click()
  await pick(page, '연필')
  await page.locator('#panel').getByTitle('닫기').click()
  await hover()
  await expect(ink).toHaveAttribute('fill', 'url(#pen-cursor-grain)')
  await expect(cursor.locator('pattern path').first()).toHaveAttribute('fill', color)

  await page.keyboard.press('v')
  await hover()
  await expect(label).toBeHidden()
  await expect(canvas).toHaveCSS('cursor', 'move')
  await hover(0.25, 0.4)
  await expect(canvas).toHaveCSS('cursor', 'default')
})

test('sketch and fill share the pen cursor and switch in place', async ({ page }, info) => {
  await setup(page)
  const art = page.locator('#art')
  const cursor = page.locator('#pen-cursor')
  const label = cursor.locator('.pen-cursor-label')
  const icon = cursor.locator('.pen-cursor-pointer')
  const marker = cursor.locator('.pen-cursor-tip > circle')
  const ink = cursor.locator('.pen-cursor-ink')
  await page.keyboard.press('p')
  await art.hover()
  const pen = await icon.innerHTML()
  const dot = await ink.boundingBox()
  await page.keyboard.press('b')
  await expect(label.locator('strong')).toHaveText('밑그림')
  await expect(label.locator('small')).toHaveText('자유곡선')
  await expect(art).toHaveCSS('cursor', 'none')
  await expect(marker).toHaveAttribute('fill', '#089bd9')
  await expect(ink).toBeHidden()
  const sketch = await icon.innerHTML()
  expect(sketch).not.toEqual(pen)
  await page.screenshot({ path: info.outputPath('sketch-cursor.png') })
  await page.mouse.down()
  await expect(icon).toBeVisible()
  await expect(label).toBeHidden()
  await expect(marker).toBeHidden()
  await page.mouse.up()
  await expect(marker).toBeVisible()
  await page.keyboard.press('f')
  await expect(label.locator('strong')).toHaveText('채우기')
  await expect(label.locator('small')).toHaveText('단색 · 덮어칠하기')
  await expect(label.locator('.fill-cursor-info')).toContainText('밑그림 + 그림 · 틈새 5 px')
  await expect(label.locator('.fill-cursor-info')).toContainText('전체 표시 레이어')
  expect(await icon.innerHTML()).not.toEqual(sketch)
  const swatch = page.locator('#colors .swatch').nth(1)
  const color = await swatch.getAttribute('title')
  await swatch.press('Enter')
  await expect(marker).toHaveAttribute('fill', color)
  await page.screenshot({ path: info.outputPath('fill-cursor.png') })
  await art.focus()
  await page.keyboard.down('Space')
  await expect(label).toBeHidden()
  await page.keyboard.up('Space')
  await expect(label).toBeVisible()
  await page.keyboard.press('p')
  await expect(ink).toBeVisible()
  await expect(marker).toBeHidden()
  await expect(label.locator('.fill-cursor-info')).toBeHidden()
  await expect(label.locator('strong')).toHaveText('기본 펜')
  expect(await icon.innerHTML()).toEqual(pen)
  expect(await ink.boundingBox()).toEqual(dot)
  await page.keyboard.press('b')
  await toolOptions(page)
  await pick(page, '밑그림 선 지우기')
  await page.locator('#panel').getByTitle('닫기').click()
  await art.hover()
  await expect(label.locator('small')).toHaveText('선 지우기')
  await expect(marker).toHaveAttribute('r', '9')
})

test('seven pens keep independent appearance through reload and SVG', async ({ page }, info) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await setup(page)
  await page.keyboard.press('p')
  const names = ['기본 펜', '연필', '붓펜', '캘리그래피', '마커', '형광펜', '만년필']
  for (const [index, name] of names.entries()) {
    await toolOptions(page)
    await pick(page, name)
    await page.locator('#panel').getByTitle('닫기').click()
    const box = await page.locator('#art').boundingBox()
    for (let k = 0; k <= 45; k++) {
      await page.mouse.move(
        box.x + box.width * (0.15 + (0.7 * k) / 45),
        box.y + box.height * (0.12 + 0.125 * index + 0.045 * Math.sin(k * 0.26)),
      )
      if (!k) await page.mouse.down()
    }
    await page.mouse.up()
  }
  const result = await save(page)
  expect(result.map((i) => i.tip)).toEqual([
    'round',
    'pencil',
    'taper',
    'flat',
    'marker',
    'highlight',
    'fountain',
  ])
  expect(result.every((i) => i.spine.startsWith('M') && i.d.length > 10)).toBe(true)
  expect(result[5].opacity).toBeLessThan(result[4].opacity)
  await page.screenshot({ path: info.outputPath('kinds.png') })
  const xml = await svg(page)
  expect(xml).toContain('stroke-linecap="butt"')
  expect(xml).toContain('<pattern')
  expect(xml).toContain('opacity="0.36"')
  expect(xml).toContain(result[6].d)
  const [project] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  await page.locator('#file').setInputFiles({
    name: 'pens.hydraw',
    mimeType: 'application/json',
    buffer: await readFile(await project.path()),
  })
  await page.locator('#go').click()
  expect(await save(page)).toEqual(result)
  await page.waitForSelector('#status[title*=저장됨]')
  await page.reload()
  await page.locator('#art').waitFor()
  expect(await save(page)).toEqual(result)
  expect(errors).toEqual([])
})

test('a marker combines shared nib, pressure, grain and dash settings through edits and export', async ({
  page,
}) => {
  const { click, drag } = await setup(page)
  await page.keyboard.press('p')
  await toolOptions(page)
  await pick(page, '마커')
  await pick(page, '직선')
  await page.locator('.pen-properties summary').click()
  await pick(page, '파선')
  for (const name of ['납작함', '필압 감도', '질감']) {
    await slider(page, name).press('End')
    await slider(page, name).blur()
  }
  await drag(200, 420, 900, 420)
  const [stroke] = await save(page)
  expect(stroke.tip).toBe('marker')
  expect(stroke.penStyle).toMatchObject({
    dash: 'dash',
    cap: 'square',
    aspect: 0.05,
    sensitivity: 1,
    grain: 1,
  })
  expect(stroke.d.match(/M/g).length).toBeGreaterThan(1)
  await expect(page.locator('.pen-properties')).toHaveJSProperty('open', true)
  await slider(page, '질감').press('Home')
  await slider(page, '질감').blur()
  expect(await save(page)).toEqual([stroke])
  const xml = await svg(page)
  expect(xml).toContain('<pattern')
  expect(xml).toContain('fill="url(#grain1)"')
  expect(xml).not.toContain('stroke-dasharray=')

  await page.keyboard.press('v')
  await click(225, 420)
  await toolOptions(page)
  await page.locator('.pen-properties summary').click()
  await slider(page, '질감').press('Home')
  await slider(page, '질감').blur()
  const [edited] = await save(page)
  expect(edited).toEqual({ ...stroke, penStyle: { ...stroke.penStyle, grain: 0 } })
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([stroke])
  await page.waitForSelector('#status[title*=저장됨]')
  await page.reload()
  await page.locator('#art').waitFor()
  expect(await save(page)).toEqual([stroke])
})

test('offline straight pen supports dashes, width change, centerline editing and baking', async ({
  page,
}, info) => {
  const { drag, click } = await setup(page, '', true)
  await page.keyboard.press('p')
  await toolOptions(page)
  await pick(page, '직선')
  await page.locator('.pen-properties summary').click()
  await pick(page, '파선')
  await page.getByLabel('선 끝').selectOption('square')
  await page.getByLabel('연결 모양').selectOption('bevel')
  await drag(200, 420, 900, 420)
  const [initial] = await save(page)
  expect(initial.points).toHaveLength(2)
  expect(initial.d.match(/M/g).length).toBeGreaterThan(5)
  const xml = await svg(page)
  expect(xml).toContain('stroke-dasharray="36 24"')
  await page.keyboard.press('v')
  await click(220, 420)
  await toolOptions(page)
  await pick(page, '붓펜')
  await slider(page, '선 굵기').press('PageUp')
  await slider(page, '선 굵기').blur()
  const [brush] = await save(page)
  expect(brush.size).toBeGreaterThan(initial.size)
  expect(brush.spine).toEqual(initial.spine)
  await pick(page, '노드 편집')
  await expect(page.locator('[data-handle=node]')).toHaveCount(2)
  await pick(page, '노드 추가')
  await click(550, 420)
  await drag(550, 420, 550, 300)
  const [edited] = await save(page)
  expect(edited.spine).not.toBe(initial.spine)
  expect(edited.penMode).toBe('edited')
  await toolOptions(page)
  await pick(page, '이동')
  await pick(page, '마커')
  const [marker] = await save(page)
  expect(marker.spine).toEqual(edited.spine)
  await pick(page, '노드 편집')
  const anchors = page.locator('[data-handle=node]')
  await expect(anchors).toHaveCount(3)
  await pick(page, '선을 면으로 변환')
  expect(await anchors.count()).toBeGreaterThan(3)
  await expect(btn(page, '선을 면으로 변환')).toHaveCount(0)
  const [baked] = await save(page)
  expect(baked.spine).toBeUndefined()
  expect(baked.opacity).toEqual(marker.opacity)
  const x = Number(await anchors.first().getAttribute('cx'))
  const y = Number(await anchors.first().getAttribute('cy'))
  await click(x, y)
  await expect(page.locator('[data-handle=node][data-selected]')).toHaveCount(1)
  await page.keyboard.press('ArrowRight')
  const [modified] = await save(page)
  expect(modified.d).not.toBe(baked.d)
  expect(modified.spine).toBeUndefined()
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([baked])
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([marker])
})

test('converting a pen in move mode opens node editing with a simpler outline', async ({
  page,
}, info) => {
  const { click } = await setup(page)
  await page.keyboard.press('p')
  const box = await page.locator('#art').boundingBox()
  for (let k = 0; k <= 150; k++) {
    await page.mouse.move(
      box.x + (box.width * (100 + k * 5)) / 1200,
      box.y + (box.height * (500 + 100 * Math.sin(k / 15))) / 900,
    )
    if (!k) await page.mouse.down()
  }
  await page.mouse.up()
  const [pen] = await save(page)
  const count = (d) => editablePath(d).reduce((total, path) => total + path.nodes.length, 0)
  await page.keyboard.press('v')
  await click(100, 500)
  await toolOptions(page)
  await pick(page, '선을 면으로 변환')
  const [face] = await save(page)
  const bakedCount = count(face.d)
  expect(bakedCount).toBeLessThan(count(pen.d) / 3)
  const anchors = page.locator('[data-handle=node]')
  await expect(anchors).toHaveCount(bakedCount)
  const strength = slider(page, '단순화 강도')
  await strength.press('End')
  await strength.blur()
  const reduce = btn(page, '노드 줄이기')
  await expect(reduce).toBeEnabled()
  await reduce.click()
  const [simplified] = await save(page)
  expect(count(simplified.d)).toBeLessThan(bakedCount)
  expect(simplified.spine).toBeUndefined()
  await page.screenshot({ path: info.outputPath('outline.png') })
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([face])
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([pen])
})

test('mobile Bezier can remove the last anchor and finish with one history entry', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { click } = await setup(page)
  await page.keyboard.press('p')
  await page.locator('#dock .active').click()
  await pick(page, '형광펜')
  await pick(page, '베지어')
  await page.screenshot({ path: info.outputPath('mobile.png') })
  await page.locator('#panel').getByTitle('닫기').click()
  await click(230, 280)
  await click(470, 400)
  await pick(page, '마지막 점 삭제')
  await expect(btn(page, '곡선 완료')).toBeDisabled()
  await click(650, 380)
  await pick(page, '곡선 완료')
  const [stroke] = await save(page)
  expect(stroke.tip).toEqual('highlight')
  expect(stroke.spine.match(/L/g)).toHaveLength(1)
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([])
})

test('Bezier anchors preview, cancel, finish, close and undo without stray points', async ({
  page,
}, info) => {
  const { drag, click } = await setup(page)
  await page.keyboard.press('p')
  await toolOptions(page)
  await pick(page, '베지어')
  await page.locator('#panel').getByTitle('닫기').click()
  await drag(180, 430, 240, 320)
  await click(450, 440)
  await page.keyboard.press('Escape')
  expect(await save(page)).toEqual([])
  await drag(180, 420, 250, 280)
  await drag(450, 410, 560, 540)
  await click(820, 380)
  await page.screenshot({ path: info.outputPath('curve.png') })
  await page.keyboard.press('Enter')
  const [open] = await save(page)
  expect(open.penMode).toBe('bezier')
  expect(open.spine).toContain('C')
  expect(open.spine).not.toContain('Z')
  await click(200, 580)
  await click(700, 580)
  await click(320, 750)
  await click(200, 580)
  const closed = await save(page)
  expect(closed).toHaveLength(2)
  expect(closed[1].spine.endsWith('Z')).toBe(true)
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([open])
  await page.keyboard.press('Control+z')
  expect(await save(page)).toEqual([])
})
