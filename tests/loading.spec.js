import { test, expect, chromium } from '@playwright/test'

test('Chrome recognizes the studio as an installable app', async ({ baseURL }) => {
  // Chrome disables app installation in Playwright's default incognito context.
  const context = await chromium.launchPersistentContext('', { channel: 'chrome', baseURL })
  try {
    const page = await context.newPage()
    await page.goto('/')
    const cdp = await context.newCDPSession(page)
    const { errors, manifest } = await cdp.send('Page.getAppManifest')
    expect(errors).toEqual([])
    expect(manifest).toMatchObject({
      name: 'Hydraw',
      display: 'kStandalone',
      startUrl: page.url(),
      scope: page.url(),
    })
    expect((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([])
  } finally {
    await context.close()
  }
})

test('the drawing menu uses each install prompt once and hides it after installation', async ({
  page,
}) => {
  await page.goto('/')
  const menu = page.locator('#top .title')
  const install = page.getByRole('button', { name: 'Hydraw 앱 설치' })
  await menu.click()
  const offer = () =>
    page.evaluate(() => {
      const event = new Event('beforeinstallprompt', { cancelable: true })
      event.prompt = () => {
        window.promptCount = (window.promptCount ?? 0) + 1
      }
      window.dispatchEvent(event)
      return event.defaultPrevented
    })
  expect(await offer()).toBe(true)
  await expect(install).toBeVisible()
  await menu.click()
  await menu.click()
  await install.click()
  await expect(install).toBeHidden()
  expect(await page.evaluate(() => window.promptCount)).toBe(1)
  await offer()
  await expect(install).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')))
  await expect(install).toBeHidden()
})

test('production studio loads the SVG and movie modules only when needed', async ({ page }) => {
  const requests = []
  page.on('request', (req) => {
    if (req.resourceType() === 'script') requests.push(new URL(req.url()).pathname)
  })
  const count = (name) => requests.filter((url) => url.startsWith('/assets/js/' + name + '-')).length
  await page.goto('/')
  await expect(page.locator('#dock .active')).toBeVisible()
  expect(count('vendor/paper')).toBe(1)
  expect(count('movie')).toBe(0)
  expect(count('svg')).toBe(0)
  await page.getByRole('button', { name: '내보내기', exact: true }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action=svg]').click(),
  ])
  expect(download.suggestedFilename()).toMatch(/\.svg$/)
  expect(count('svg')).toBe(1)
  expect(count('movie')).toBe(0)
  await page.locator('[data-action=movie]').first().click()
  await expect(page.locator('#movie')).toBeVisible()
  expect(count('movie')).toBe(1)
})
