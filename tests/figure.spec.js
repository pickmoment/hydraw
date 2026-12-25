import { test, expect } from '@playwright/test'
import {
  setup,
  toolOptions,
  savedProject,
  currentFrame,
  openProjectFile,
  save,
} from './canvas-helpers.js'

async function addFigure(page) {
  await page.keyboard.press('b')
  await toolOptions(page)
  await page.getByRole('button', { name: '인체 모형 추가' }).click()
  await expect(page.locator('.figure-mannequin path').first()).toBeVisible()
}
const read = async (page) => currentFrame((await savedProject(page)).data)
const apply = (page) => page.locator('[data-figure-apply]').click()
const edit = (page) => page.locator('#properties [data-action="editFigure"]').click()
const guides = (page) => page.locator('[data-divider]')

test('pose manipulation, placement, duplicate, undo and file round trip', async ({ page }, info) => {
  await setup(page)
  await page.keyboard.press('3')
  await addFigure(page)
  const modal = page.locator('#modal')
  await modal.screenshot({ path: info.outputPath('editor.png') })
  const wrist = page.locator('[data-joint="leftWrist"]')
  const before = await wrist.getAttribute('transform')
  const { x, y, width, height } = await wrist.boundingBox()
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x + 40, y - 65, { steps: 4 })
  await page.mouse.up()
  await expect(wrist).not.toHaveAttribute('transform', before)
  await page.locator('[name=depth]').press('ArrowRight')
  await page.locator('[name=heads]').press('ArrowLeft')
  await page.locator('[name=build]').press('ArrowRight')
  await page.locator('.figure-stage').press('Shift+ArrowRight')
  await page.locator('[data-joint=head]').press('ArrowUp')
  await apply(page)
  await expect(page.locator('[data-divider][data-selected]').first()).toBeVisible()
  const initial = await read(page)
  const [f] = initial.figures
  expect(f.mode).toBe('volume')
  expect(f.rig).toMatchObject({ yaw: 15, heads: 6.9, build: 1.01 })
  expect(f.rig.headPitch).not.toBe(0)
  expect(f.count).toBeGreaterThan(10)
  await page.keyboard.press('Shift+ArrowRight')
  await page.locator('#properties [data-action="duplicate"]').click()
  await edit(page)
  await page.locator('[data-figure-preset="running"]').click()
  await page.locator('[data-figure-mode="skeleton"]').click()
  await apply(page)
  const { data } = await savedProject(page)
  const frame = currentFrame(data)
  expect(frame.figures).toHaveLength(2)
  expect(frame.figures[0].m[4]).toBeCloseTo(f.m[4] + 10)
  expect(frame.figures[1].m[4]).toBeCloseTo(f.m[4] + 38)
  expect(frame.figures[1].rig.preset).toBe('running')
  expect(frame.figures[1].rig.heads).toBe(6.9)
  expect(frame.figures[1].start).toBe(f.count)
  await page.keyboard.press('Control+z')
  expect((await read(page)).figures[1].rig).toEqual(f.rig)
  await openProjectFile(page, data)
  await expect(guides(page)).toHaveCount(frame.dividers.length)
  const point = await guides(page)
    .last()
    .evaluate((p) => {
      const q = p.getPointAtLength(0).matrixTransform(p.getScreenCTM())
      return [q.x, q.y]
    })
  await page.mouse.dblclick(...point)
  await expect(page.locator('[data-figure-preset="running"]')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('[data-figure-preset="seated"]').click()
  await page.keyboard.press('Escape')
  expect((await read(page)).figures).toEqual(frame.figures)
  await page.locator('[data-action="detachFigure"]').click()
  expect((await read(page)).figures).toHaveLength(1)
  await page.keyboard.press('Control+z')
  expect((await read(page)).figures).toEqual(frame.figures)
})

test('closed outline can be filled and traced while the figure remains editable', async ({
  page,
}, info) => {
  const { click } = await setup(page)
  await addFigure(page)
  await page.locator('[data-figure-mode="outline"]').click()
  await apply(page)
  await page.screenshot({ path: info.outputPath('canvas.png') })
  await edit(page)
  await expect(page.locator('[data-figure-mode="outline"]')).toHaveAttribute('aria-pressed', 'true')
  await apply(page)
  await page.keyboard.press('f')
  await click(600, 300)
  const [paint] = await save(page)
  expect(paint.d).toBeTruthy()
  expect(paint.d).not.toMatch(/^M0[, ]0/)
  await page.keyboard.press('v')
  await page.locator('[data-action="selectDividers"]').click()
  await page.locator('[data-action="traceDividers"]').click()
  expect((await savedProject(page)).ink.length).toBe(await guides(page).count())
  await page.keyboard.press('Delete')
  expect((await read(page)).figures).toBeUndefined()
  await expect(guides(page)).toHaveCount(0)
})

test('moving a figure and changing guide modes preserves placement and other guides', async ({
  page,
}, info) => {
  const { drag } = await setup(page)
  await addFigure(page)
  await apply(page)
  const first = await read(page)
  await drag(600, 150, 695, 210)
  const moved = await read(page)
  expect(moved.figures[0].m[4] - first.figures[0].m[4]).toBeCloseTo(95, -1)
  await addFigure(page)
  await page.locator('[data-figure-preset=running]').click()
  await page.locator('[data-figure-mode=skeleton]').click()
  await apply(page)
  const second = await read(page)
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-construction]')).toHaveCount(second.dividers.length)
  const firstGuide = await guides(page)
    .first()
    .evaluate((p) => {
      const q = p.getPointAtLength(1).matrixTransform(p.getScreenCTM())
      return [q.x, q.y]
    })
  await page.mouse.click(...firstGuide)
  await edit(page)
  await page.locator('[data-figure-mode=outline]').click()
  await apply(page)
  await page.keyboard.press('Escape')
  const latest = await read(page)
  expect(latest.figures[0].m).toEqual(moved.figures[0].m)
  expect(latest.figures[1].start).toBe(latest.figures[0].count)
  expect(latest.dividers.slice(latest.figures[1].start)).toEqual(
    second.dividers.slice(second.figures[1].start),
  )
  await expect(page.locator('[data-construction]')).toHaveCount(latest.figures[1].count)
  await page.screenshot({ path: info.outputPath('mixed.png') })
})

test('offline narrow screen supports pose presets and front view', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page, '', true)
  await addFigure(page)
  const modal = page.locator('#modal')
  await page.locator('[data-figure-preset=running]').click()
  await page.screenshot({ path: info.outputPath('mobile.png') })
  expect(await modal.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await page.locator('[data-figure-front]').click()
  await expect(page.locator('[name=yaw]')).toHaveValue('0')
  await page.locator('[data-figure-mode=skeleton]').click()
  await page.setViewportSize({ width: 320, height: 568 })
  await page.locator('[name=depth]').scrollIntoViewIfNeeded()
  await expect(page.locator('.figure-stage')).toBeInViewport({ ratio: 0.95 })
  expect(await modal.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: info.outputPath('small.png') })
  await apply(page)
  await expect(guides(page).first()).toBeAttached()
  await page.reload()
  await expect(guides(page).first()).toBeAttached()
  expect((await read(page)).figures[0]).toMatchObject({
    rig: { preset: 'running', yaw: 0 },
    mode: 'skeleton',
  })
})
