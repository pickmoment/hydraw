import { test, expect } from '@playwright/test'
import { setup, save } from './canvas-helpers.js'

test('drawing, comic and animation share the top bar on desktop and phones', async ({ page }) => {
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: '작업 선택' })
  await expect(nav.getByRole('button')).toHaveText(['그림', '만화', '애니메이션'])
  for (const width of [1440, 900, 561, 390, 375, 360, 320]) {
    await page.setViewportSize({ width, height: 640 })
    await expect(nav).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#top .primary')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#top .title')).toBeInViewport({ ratio: 1 })
  }
  await nav.getByRole('button', { name: '그림', exact: true }).click()
  await expect(page.locator('.gallery-layout')).toBeHidden()
  await page.locator('#top .title').click()
  const panel = page.locator('#panel')
  await expect(panel).not.toContainText(/만화|애니메이션/)
  await expect(panel.getByRole('button', { name: '파일', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(panel.locator('[data-action=save]')).toBeVisible()
  await expect(panel.locator('#photoWorkOnly')).toBeHidden()
  await panel.getByRole('button', { name: '삽입' }).click()
  await expect(panel.locator('[data-action=save]')).toBeHidden()
  await panel.locator('#photoWorkOnly').check()
  await panel.getByRole('button', { name: '파일', exact: true }).click()
  await expect(panel.locator('[data-action=save]')).toBeVisible()
  await panel.getByRole('button', { name: '삽입' }).click()
  await expect(panel.locator('#photoWorkOnly')).toBeChecked()
  await page.keyboard.press('Escape')
  await page.locator('#top .title').click()
  await expect(panel.locator('[data-action=save]')).toBeVisible()
})

test('switching modes preserves the current page, frame and undo history without opening a launcher', async ({
  page,
}) => {
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: '작업 선택' })
  async function switchTo(name) {
    await nav.getByRole('button', { name, exact: true }).click()
    await expect(nav.locator('[aria-current]')).toHaveText(name)
    await expect(page.locator('.project-launcher:visible')).toHaveCount(0)
  }
  await switchTo('만화')
  await switchTo('만화')
  await page.locator('.toon-head .title').click()
  await page.locator('.toon-menu [data-cmd=list]').click()
  await expect(page.locator('.toon-books .launcher-empty')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('.toon-footer [data-cmd=add]').click()
  await switchTo('애니메이션')
  await switchTo('애니메이션')
  await page.locator('#top .title').click()
  await page.locator('[data-action="animation:list"]').click()
  await expect(page.locator('.animation-list .launcher-empty')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('[data-timeline=next]').click()
  await page.locator('#art').click()
  await expect(page.locator('#top [data-action=undo]')).toBeEnabled()
  await switchTo('그림')
  await expect(page.locator('#top .title')).toHaveText('해안의 오후')
  await switchTo('애니메이션')
  await expect(page.locator('#tl-grid .tl-now')).toHaveText('2')
  await expect(page.locator('#top [data-action=undo]')).toBeEnabled()
  await switchTo('만화')
  await expect(page.locator('.toon-footer > span')).toHaveText('2 / 2')
  await page.locator('.toon-head [data-cmd=undo]').click()
  await expect(page.locator('.toon-footer > span')).toHaveText('1 / 1')
})

test('project launchers share creation, resume and file controls across layouts', async ({ page }) => {
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: '작업 선택' })
  const dialog = page.locator('dialog[open]:has(.project-launcher)')
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 720 })
    let layout
    for (const [name, extension] of [
      ['그림', '.hydraw'],
      ['만화', '.hydraw-comic'],
      ['애니메이션', '.hydraw-anim'],
    ]) {
      const entry = nav.getByRole('button', { name, exact: true })
      await entry.click()
      const title = page.getByRole('button', { name: new RegExp('^' + name + ' 메뉴') })
      await expect(title).toBeVisible()
      await expect(dialog).toHaveCount(0)
      await title.click()
      await page
        .getByRole('region', { name: name + ' 메뉴' })
        .getByRole('button', { name: '새 ' + name, exact: true })
        .click()
      await expect(dialog).toHaveAccessibleName(name + ' 시작하기')
      const create = dialog.getByRole('region', { name: '새로 만들기' })
      const resume = dialog.getByRole('region', { name: '이어 하기' })
      await expect(create.locator('.primary')).toBeVisible()
      await expect(create.locator('.launcher-examples canvas').first()).toBeVisible()
      const positions = await dialog.evaluate((el) => {
        const offset = (selector) =>
          el.querySelector(selector).getBoundingClientRect().left - el.getBoundingClientRect().left
        return [el.clientWidth, offset('.launcher-open'), offset('.launcher-create')]
      })
      layout ??= positions
      expect(positions).toEqual(layout)
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      expect(
        await create
          .locator('.launcher-actions button')
          .evaluateAll((buttons) => buttons.every((b) => b.scrollWidth <= b.clientWidth + 1)),
      ).toBe(true)
      if (width === 320) {
        await expect(resume).toBeHidden()
        await dialog.getByRole('button', { name: '이어 하기' }).click()
        await expect(create).toBeHidden()
      }
      await expect(resume).toBeVisible()
      const [picker] = await Promise.all([
        page.waitForEvent('filechooser'),
        dialog.getByRole('button', { name: '프로젝트 열기' }).click(),
      ])
      expect(await picker.element().getAttribute('accept')).toContain(extension)
      await picker.setFiles([])
      await expect(dialog).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(title).toBeFocused()
    }
  }
})

test('model commands explain a locked layer and become usable after unlocking', async ({ page }) => {
  await setup(page)
  const panel = page.locator('#panel')
  for (const locked of [true, false]) {
    await page.locator('#side .layer-button').click()
    await panel
      .locator('.current')
      .getByTitle(locked ? '레이어 잠금' : '잠금 해제')
      .click()
    await page.locator('#top .title').click()
    await panel.getByRole('button', { name: '삽입' }).click()
    for (const action of ['addSolid', 'addFigure'])
      await expect(panel.locator(`[data-action=${action}]`)).toHaveJSProperty('disabled', locked)
    if (locked) await expect(panel.getByText(/잠금을 해제하세요/)).toBeVisible()
  }
  await panel.getByRole('button', { name: '인체 모형 추가' }).click()
  await expect(page.getByRole('dialog', { name: '인체 포즈 편집기' })).toBeVisible()
})

test('insert shortcuts reach the same sources from the file menu and collapsed sketch panel', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  const panel = page.locator('#panel')
  const jump = panel.getByRole('button', { name: '삽입', exact: true })
  const sources = panel.getByRole('group', { name: '모형과 부품' })
  const checkSources = async () => {
    await jump.click()
    await expect(sources.getByRole('button').first()).toBeFocused()
    await expect(sources.getByRole('button')).toHaveText(['입체 모형 추가', '인체 모형 추가', '내 부품'])
    await expect(sources).toBeInViewport({ ratio: 1 })
    expect((await sources.boundingBox()).y).toBeGreaterThanOrEqual(
      await panel.locator('.heading').evaluate((el) => el.getBoundingClientRect().bottom),
    )
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  }
  await page.locator('#top .title').click()
  await checkSources()
  await page.keyboard.press('Escape')
  await page.keyboard.press('b')
  await page.locator('#quick-tool').click()
  await expect(panel.getByRole('button', { name: '직선' })).toBeInViewport()
  await panel.getByRole('button', { name: '도구 설정 접기' }).click()
  await checkSources()
  await sources.getByText('내 부품').click()
  await expect(page.locator('#part-library')).toBeVisible()
})

test('Escape dismisses a menu without discarding selected paint targets', async ({ page }) => {
  const { click } = await setup(page, '<rect width="500" height="400" fill="#123456"/>')
  await click(100, 100)
  await page.keyboard.press('f')
  const indicator = await page.locator('#properties .selection-mode').elementHandle()
  const menu = page.locator('#top .title')
  await menu.press('Enter')
  expect(await indicator.evaluate((el) => el.isConnected)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await expect(page.locator('#properties .selection-mode')).toContainText('선택한 면 1개')
  await expect(page.locator('[data-selected-paint]')).toHaveCount(1)
})

test('returning from each sidebar panel restores the active pen settings', async ({ page }) => {
  await page.goto('/')
  const pen = page.locator('#dock [data-action="tool:pen"]')
  await pen.click()
  const details = page.locator('#properties .pen-properties')
  await details.locator('summary').click()
  for (const selector of [
    '#current-color',
    '#side [data-action="panel:board"]',
    '#dock .symmetry-tool',
    '#side .layer-button',
  ]) {
    await page.locator(selector).click()
    await page.getByRole('button', { name: /도구 속성으로 돌아가기.*펜/ }).click()
    await expect(pen).toBeFocused()
    await expect(details).toHaveJSProperty('open', true)
  }
})

test('menu navigation keeps the selected object and restores keyboard focus', async ({ page }) => {
  const { click } = await setup(page, '<rect x="200" y="200" width="500" height="400"/>')
  await click(320, 300)
  const handles = page.locator('#overlay [data-handle=scale]')
  await expect(handles).toHaveCount(4)
  const before = await handles.first().boundingBox()
  const menu = page.getByRole('button', { name: /^그림 메뉴/ })
  const panel = page.getByRole('region', { name: '그림 메뉴' })
  await menu.press('Enter')
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  await expect(panel.getByRole('button', { name: '새 그림' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(panel.getByRole('button', { name: '그림 목록' })).toBeFocused()
  await page.keyboard.press('Delete')
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  expect(await handles.first().boundingBox()).toEqual(before)
  await menu.press('Enter')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: '그리기 가이드' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await menu.press('Enter')
  await page.keyboard.press('End')
  await page.keyboard.press('Tab')
  await expect(panel).toBeHidden()
  await expect(page.locator('#top .drawing-library')).toBeFocused()
})

test('toolbar has one tab stop and opens settings without losing the pen', async ({ page }) => {
  await page.goto('/')
  const dock = page.getByRole('toolbar', { name: '그리기 도구' })
  await expect(dock.locator('[tabindex="0"]')).toHaveCount(1)
  await dock.getByRole('button', { name: '선택' }).press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  const pen = dock.getByRole('button', { name: '펜' })
  await expect(pen).toBeFocused()
  await expect(pen).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(pen).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.locator('#panel').getByTitle('닫기')).toBeFocused()
  const line = page.locator('#panel').getByText('직선', { exact: true })
  await line.press('Space')
  await expect(line).toHaveAttribute('aria-pressed', 'true')
  await expect(line).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(pen).toBeFocused()
  await expect(pen).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog').getByText('펜', { exact: true })).toBeVisible()
})

test('closing a menu on the canvas does not leave a pen dot', async ({ page }) => {
  const { click } = await setup(page)
  await page.keyboard.press('p')
  await page.locator('#top .title').click()
  await click(900, 450)
  await expect(page.locator('#panel')).toBeHidden()
  await expect(page.locator('#dock .active')).toHaveText('펜')
  expect(await save(page)).toEqual([])
})

test('menu stays usable on short screens and across layout changes', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  const menu = page.locator('#top .title')
  await menu.press('Enter')
  const panel = page.locator('#panel')
  await panel.getByRole('button', { name: '화면 설정' }).click()
  await expect(panel.getByRole('button', { name: '시스템' })).toBeFocused()
  const dark = panel.getByRole('button', { name: '다크' })
  await dark.press('Enter')
  await expect(dark).toHaveAttribute('aria-pressed', 'true')
  await expect(dark).toBeFocused()
  await page.keyboard.press('End')
  const help = panel.locator('[data-action=help]')
  await expect(help).toBeInViewport({ ratio: 1 })
  await expect(panel.getByTitle('닫기')).toBeInViewport({ ratio: 1 })
  expect(await panel.evaluate((p) => p.scrollWidth - p.clientWidth)).toBeLessThanOrEqual(1)
  await page.setViewportSize({ width: 1024, height: 660 })
  await expect(page.locator('#dock')).toHaveAttribute('aria-orientation', 'vertical')
  await expect(help).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await page.locator('#top .primary').press('Enter')
  await expect(page.locator('#scale')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('#top .primary')).toBeFocused()
})

test('landscape palette and zoom controls do not cover each other', async ({ page }) => {
  await page.goto('/')
  for (const width of [480, 568, 640, 667, 844]) {
    await page.setViewportSize({ width, height: 320 })
    const palette = await page.locator('#workspace-controls').boundingBox()
    const zoom = await page.locator('#zoom').boundingBox()
    expect(palette.x + palette.width).toBeLessThan(zoom.x)
    await expect(page.locator('#colors .swatch').first()).toBeInViewport({ ratio: 1 })
    await page.locator('#dock [data-action="panel:sym"]').click()
    await expect(page.locator('#panel h2')).toHaveText('대칭')
    await page.keyboard.press('Escape')
  }
})
