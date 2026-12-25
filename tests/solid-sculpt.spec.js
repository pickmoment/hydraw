import { expect, test } from '@playwright/test'
import { setup, toolOptions, savedProject } from './canvas-helpers.js'

test.use({ hasTouch: true })

async function adjust(page, name, value) {
  await page.locator('.solid-editor [name=' + name + ']').evaluate((input, value) => {
    input.value = value
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(new Event('change'))
  }, value)
}

async function open(page) {
  if (page.viewportSize().width < 600) await page.keyboard.press('b')
  else await page.locator('#dock [data-action="tool:sketch"]').click()
  await toolOptions(page)
  await page.getByRole('button', { name: '입체 모형 추가' }).click()
  await expect(page.locator('.solid-editor')).toBeVisible()
}
const press = (page, key) => page.locator('[data-solid-' + key + ']').click()
const picture = (page) => page.locator('.solid-stage image').getAttribute('href')
const stageCenter = async (page) => {
  const box = await page.locator('.solid-stage').boundingBox()
  return [box.x + box.width / 2, box.y + box.height / 2]
}

test('sculpt strokes survive history, saving, reload and 2D conversion', async ({ page }, info) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await setup(page)
  await open(page)
  await press(page, 'tab=sculpt')
  await expect(page.locator('[data-solid-merge]')).toBeDisabled()
  await press(page, 'tab=object')
  await press(page, 'add=sphere')
  await press(page, 'add=capsule')
  await press(page, 'view=front')
  await press(page, 'tab=sculpt')
  await press(page, 'merge')
  await expect(page.locator('[data-solid-tab=object]')).toBeDisabled()
  const [x, y] = await stageCenter(page)
  const initial = await picture(page)
  await page.mouse.move(x, y)
  await expect(page.locator('.solid-cursor')).toBeVisible()
  await page.mouse.down()
  await page.mouse.move(x - 20, y + 12, { steps: 4 })
  await page.mouse.up()
  await expect.poll(() => picture(page)).not.toEqual(initial)
  const pulled = await picture(page)
  await page.keyboard.press('Control+z')
  await expect.poll(() => picture(page)).toEqual(initial)
  await page.keyboard.press('Control+y')
  await expect.poll(() => picture(page)).toEqual(pulled)
  for (const key of ['inflate', 'press', 'smooth']) {
    await press(page, 'brush=' + key)
    const before = await picture(page)
    await page.mouse.click(x + 15, y)
    await expect.poll(() => picture(page)).not.toEqual(before)
  }
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await expect(page.locator('[data-solid-select]')).toHaveCount(2)
  await page.mouse.move(x + 100, y)
  await page.mouse.down()
  await page.mouse.move(x + 140, y + 20)
  await page.mouse.up()
  await expect(page.locator('.solid-editor [name=yaw]')).not.toHaveValue('0')
  const final = await picture(page)
  await press(page, 'revert')
  await expect(page.locator('[data-solid-add=sphere]')).toBeVisible()
  await press(page, 'undo')
  await expect.poll(() => picture(page)).toEqual(final)
  await press(page, 'library')
  await page.locator('[name=modelName]').fill('조각 연습')
  await page.locator('[data-model-save]').click()
  await expect(page.locator('[data-model-status]')).toContainText('저장했어요')
  await page.reload()
  await open(page)
  await press(page, 'library')
  await expect(page.locator('[data-model-insert]')).toBeDisabled()
  await page.locator('[data-model-load]').click()
  await expect(page.locator('[data-solid-revert]')).toBeVisible()
  await expect.poll(() => picture(page)).toEqual(final)
  await page.locator('#modal').screenshot({ path: info.outputPath('sculpt.png') })
  await press(page, 'mode=outline')
  await press(page, 'apply')
  const { layers } = await savedProject(page)
  expect(layers[0].dividers.length).toBeGreaterThan(0)
  expect(layers[0].items).toEqual([])
  expect(errors).toEqual([])
})

test('offline mobile sculpting supports a touch brush and retains the mannequin joints', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await setup(page, '', true)
  await open(page)
  await press(page, 'library')
  await press(page, 'figure')
  await press(page, 'tab=sculpt')
  await press(page, 'merge')
  await press(page, 'brush=inflate')
  const [x, y] = await stageCenter(page)
  const before = await picture(page)
  await page.touchscreen.tap(x, y)
  await expect.poll(() => picture(page)).not.toEqual(before)
  await page.locator('#modal').screenshot({ path: info.outputPath('mobile-sculpt.png') })
  expect(
    await page.locator('.solid-editor').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(2)
  await press(page, 'revert')
  await expect(page.locator('[data-solid-select]')).toHaveCount(16)
  await expect(page.locator('[data-solid-select]').filter({ hasText: '연결' })).toHaveCount(15)
})

test('shape a bird from ellipsoids and edit its silhouette with a resized brush', async ({
  page,
}, info) => {
  await setup(page)
  await open(page)
  const set = (values) =>
    page.locator('.solid-editor').evaluate((editor, values) => {
      for (const [key, n] of Object.entries(values)) {
        const input = editor.querySelector('input[name="' + key + '"]')
        input.value = n
        input.dispatchEvent(new Event('input'))
        input.dispatchEvent(new Event('change'))
      }
    }, values)
  for (const [width, height, depth, x, y, z, rz = 0] of [
    [224, 145, 152, 13, -53, 0],
    [126, 131, 124, -57, 48, 0],
    [99, 33, 78, -127, 32, 0, 5],
    [110, 59, 86, 98, -24, 0, 28],
    [136, 78, 55, 23, -48, 77, 14],
    [136, 78, 55, 23, -48, -77, 14],
  ]) {
    await press(page, 'add=sphere')
    await set({ width, height, depth, x, y, z, rz })
  }
  await set({ yaw: -28, pitch: 10, zoom: 1.6 })
  await press(page, 'tab=sculpt')
  await set({ blend: 22 })
  await press(page, 'merge')
  await set({ radius: 53, strength: 60, falloff: 90 })
  const [x, y] = await stageCenter(page)
  const point = await page.locator('.solid-stage').evaluate((s) => {
    const p = new DOMPoint(494, 249).matrixTransform(s.getScreenCTM())
    return [p.x, p.y]
  })
  const before = await picture(page)
  await page.mouse.move(...point)
  await page.mouse.down()
  await page.mouse.move(point[0] + 28, point[1] - 31, { steps: 4 })
  await page.mouse.up()
  await expect.poll(() => picture(page)).not.toEqual(before)
  await expect(page.locator('.solid-editor [name=yaw]')).toHaveValue('-28')
  await press(page, 'brush=press')
  await set({ radius: 23, strength: 90 })
  await page.mouse.click(x - 107, y - 100, { clickCount: 3, delay: 80 })
  await page.mouse.move(x + 85, y + 72)
  await expect(page.locator('.solid-cursor')).toBeVisible()
  await page.locator('#modal').screenshot({ path: info.outputPath('bird.png') })
  await press(page, 'mode=outline')
  await expect(page.locator('.solid-stage g[fill=none] path[pointer-events=none]')).toHaveAttribute(
    'd',
    /^M[^M]+Z$/,
  )
})

test('protect both sides, undo clearing, refine, reopen and remove protection', async ({
  page,
}, info) => {
  await setup(page)
  await open(page)
  await press(page, 'add=sphere')
  await press(page, 'view=front')
  await adjust(page, 'zoom', 2.5)
  await press(page, 'tab=sculpt')
  await press(page, 'merge')
  await adjust(page, 'radius', 32)
  await page.locator('[name=sculptSymmetry]').check()
  await press(page, 'brush=protect')
  const [x, y] = await stageCenter(page)
  const mask = page.locator('.solid-stage [data-solid-protected]')
  await page.mouse.move(x - 54, y - 22)
  await expect(page.locator('.solid-mirror-cursor')).toBeVisible()
  await page.mouse.click(x - 54, y - 22)
  await expect(mask).toBeAttached()
  expect((await mask.boundingBox()).width).toBeGreaterThan(140)
  await press(page, 'brush=inflate')
  const before = await picture(page)
  await page.mouse.click(x - 54, y - 22)
  await page.mouse.move(x - 49, y + 50)
  await page.locator('#modal').screenshot({ path: info.outputPath('protected.png') })
  expect(await picture(page)).toEqual(before)
  await press(page, 'unmask')
  await expect(mask).toHaveCount(0)
  await press(page, 'undo')
  await expect(mask).toBeAttached()
  await press(page, 'refine')
  await press(page, 'library')
  await expect(mask).toHaveCount(0)
  await page.locator('[name=modelName]').fill('표면 보호')
  await page.locator('[data-model-save]').click()
  await press(page, 'reset')
  await press(page, 'library')
  await page.locator('[data-model-load]').click()
  await expect(mask).toBeAttached()
  await expect(page.locator('[name=sculptSymmetry]')).toBeChecked()
  await press(page, 'brush=erase')
  await adjust(page, 'radius', 49)
  await page.mouse.click(x - 54, y - 22)
  await expect(mask).toHaveCount(0)
})

test('pose a sculpted figure without changing the rest skin and reuse it offline', async ({
  page,
}, info) => {
  await setup(page, '', true)
  await open(page)
  await press(page, 'library')
  await press(page, 'figure')
  await press(page, 'view=front')
  await press(page, 'tab=sculpt')
  await press(page, 'merge')
  await press(page, 'brush=inflate')
  const [x, y] = await stageCenter(page)
  const unedited = await picture(page)
  await page.mouse.click(x, y)
  await expect.poll(() => picture(page)).not.toEqual(unedited)
  const rest = await picture(page)
  await press(page, 'pose')
  const joints = page.locator('[name=poseJoint]')
  await joints.selectOption('3')
  await expect(joints.locator('option:checked')).toContainText('왼쪽 위팔')
  await adjust(page, 'poseZ', 45)
  await expect(page.locator('[data-solid-pivot]')).toBeVisible()
  await expect.poll(() => picture(page)).not.toEqual(rest)
  const posed = await picture(page)
  await page.locator('#modal').screenshot({ path: info.outputPath('pose.png') })
  await press(page, 'rest')
  await expect.poll(() => picture(page)).toEqual(rest)
  await press(page, 'pose')
  await expect.poll(() => picture(page)).toEqual(posed)
  await press(page, 'library')
  await page.locator('[name=modelName]').fill('관절 조각')
  await page.locator('[data-model-save]').click()
  await press(page, 'reset')
  await press(page, 'library')
  await page.locator('[data-model-load]').click()
  await expect.poll(() => picture(page)).toEqual(posed)
  await press(page, 'reset-pose')
  await expect.poll(() => picture(page)).toEqual(rest)
  await press(page, 'undo')
  await expect.poll(() => picture(page)).toEqual(posed)
  await press(page, 'apply')
  expect((await savedProject(page)).layers[0].dividers.length).toBeGreaterThan(0)
})

test('subtract a cylinder and export the hole without losing the source', async ({ page }) => {
  await setup(page)
  await open(page)
  await press(page, 'view=front')
  await press(page, 'add=box')
  await press(page, 'add=cylinder')
  for (const [key, value] of Object.entries({ width: 36, height: 180, depth: 36, x: 0, z: 0, rx: 90 }))
    await adjust(page, key, value)
  await press(page, 'tab=sculpt')
  await page.locator('[name=hardMerge]').check()
  await expect(page.locator('[name=blend]')).toBeDisabled()
  await page.locator('.solid-cutters summary').click()
  await page.locator('.solid-cutters input').last().check()
  await press(page, 'merge')
  await expect(page.locator('[data-solid-revert]')).toBeVisible()
  await press(page, 'mode=outline')
  await expect(page.locator('.solid-stage g[fill=none] path[pointer-events=none]')).toHaveAttribute(
    'd',
    /^M[^M]+ZM[^M]+Z$/,
  )
  await press(page, 'revert')
  await expect(page.locator('[data-solid-select]')).toHaveCount(2)
  await press(page, 'undo')
  await press(page, 'apply')
  expect((await savedProject(page)).layers[0].dividers.length).toBe(2)
})

test('a pen delivers pressure to sculpting and can switch to fixed strength', async ({ page }) => {
  await setup(page)
  await open(page)
  await press(page, 'add=sphere')
  await press(page, 'tab=sculpt')
  await press(page, 'merge')
  await press(page, 'brush=inflate')
  const [x, y] = await stageCenter(page)
  const input = await page.context().newCDPSession(page)
  const before = await picture(page)
  async function stamp(force) {
    const point = { x, y, pointerType: 'pen', button: 'left', clickCount: 1 }
    await input.send('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', buttons: 1, force })
    await input.send('Input.dispatchMouseEvent', {
      ...point,
      type: 'mouseReleased',
      buttons: 0,
      force: 0,
    })
    await expect.poll(() => picture(page)).not.toEqual(before)
    const image = await picture(page)
    await press(page, 'undo')
    await expect.poll(() => picture(page)).toEqual(before)
    return image
  }
  const light = await stamp(0.2)
  const firm = await stamp(1)
  expect(light === firm).toBe(false)
  await page.locator('[name=penPressure]').uncheck()
  expect(await stamp(0.2)).toEqual(firm)
})
