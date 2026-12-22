import { test, expect } from '@playwright/test'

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
