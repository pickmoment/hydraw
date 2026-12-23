import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const latin = 'node_modules/@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2'

async function openPicker(page, y) {
  await page.goto('/')
  await page.locator('[data-action="tool:text"]').click()
  await page.locator('#art').click({ position: { x: 150, y } })
  await page.getByLabel('텍스트 입력').fill('Hydraw')
  await page.locator('.font-picker summary').click()
}

async function commitText(page, family) {
  await expect(page.getByLabel('텍스트 입력')).toHaveCSS('font-family', family)
  await page.getByRole('button', { name: '입력 완료' }).click()
  await expect(page.getByLabel('텍스트 입력')).toHaveCount(0)
  await page.locator('#dock .tool.active').click()
  await expect(page.locator('.text-sample')).toHaveText('Hydraw')
  await page.waitForSelector('#status[title*=저장됨]')
}

test('font picker requests only matching subsets and reuses its offline cache', async ({
  page,
}, info) => {
  const requests = []
  const headers = { 'Access-Control-Allow-Origin': '*' }
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, async (route) => {
    const url = new URL(route.request().url())
    requests.push(url)
    if (requests.length > 2) return route.abort()
    if (url.hostname === 'fonts.googleapis.com') {
      return route.fulfill({
        headers,
        contentType: 'text/css',
        body: ['U+AC00-D7A3', 'U+0000-00FF']
          .map(
            (range, i) =>
              '@font-face { font-family: Jua; unicode-range: ' +
              range +
              '; src: url(https://fonts.gstatic.com/' +
              i +
              '.woff2) format("woff2"); }',
          )
          .join('\n'),
      })
    }
    return route.fulfill({ headers, path: latin, contentType: 'font/woff2' })
  })
  for (const y of [120, 320]) {
    await openPicker(page, y)
    await expect(page.locator('.font-swatch')).toHaveCount(63)
    if (y === 120) await page.screenshot({ path: info.outputPath('fonts.png') })
    await page.getByLabel('글꼴 검색').fill('Jua')
    if (y === 120) expect(requests).toHaveLength(0)
    await page.locator('.font-name').filter({ hasText: '주아' }).click()
    await commitText(page, /jua/)
    expect(requests).toHaveLength(2)
    expect([...requests[0].searchParams]).toEqual([['family', 'Jua:wght@400']])
    expect(requests[1].pathname).toBe('/1.woff2')
  }
})

test('imported fonts remain selectable and usable after reopening the editor', async ({ page }) => {
  await openPicker(page, 120)
  await page.getByLabel('글꼴 파일').setInputFiles({
    name: '내 디자인.woff2',
    mimeType: 'font/woff2',
    buffer: await readFile(latin),
  })
  await expect(page.locator('.font-picker summary')).toHaveText('내 디자인')
  await commitText(page, /local-/)
  await openPicker(page, 320)
  await page.getByLabel('글꼴 분류').selectOption('내 글꼴')
  await page.locator('.font-name').filter({ hasText: '내 디자인' }).click()
  await commitText(page, /local-/)
})
