import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { setup, savedProject, currentFrame, openProjectFile } from './canvas-helpers.js'

async function exported(page, format) {
  await page.locator('[data-action="panel:export"]').click()
  if (format === 'png') await page.locator('#scale').selectOption('1')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator(`[data-action="${format}"]`).click(),
  ])
  return readFile(await file.path())
}

test('offline ink, washes and hatching stay editable under the page look and export together', async ({
  page,
}) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const { click, drag, color } = await setup(
    page,
    '<path d="M100 720V320L260 190L420 320V720Z" fill="#afa498"/>' +
      '<path d="M440 720V240L600 110L760 240V720Z" fill="#928d78"/>' +
      '<path d="M780 720V360L940 230L1100 360V720Z" fill="#dab369"/>',
    true,
  )
  const choose = (name) => page.locator('#properties').getByRole('button', { name, exact: true }).click()
  await page.keyboard.press('f')
  for (const [i, medium] of ['해칭', '수채 번짐', '교차 해칭'].entries()) {
    await color(i + 2)
    await choose(medium)
    await click(260 + i * 340, 500)
    await choose('채색 편집 완료')
  }
  await page.keyboard.press('p')
  await color(0)
  await choose('만년필')
  await choose('직선')
  await drag(80, 755, 1120, 755)
  const frame = async () => currentFrame((await savedProject(page)).data)
  const items = (await frame()).layers.at(-1).items
  expect(items.map((i) => i.medium ?? i.tip)).toEqual(['hatch', 'wetwash', 'crosshatch', 'fountain'])
  expect(items[3]).toMatchObject({ penMode: 'line', spine: expect.stringMatching(/^M/) })

  await page.locator('#top .title').click()
  await page.locator('[data-action=artLooks]').click()
  await page.locator('.art-looks [data-scope=all]').click()
  await page.locator('.art-looks [data-look=urban]').click()
  await page.locator('#look-strength').fill('78')
  await page.locator('#look-apply').click()
  const { data } = await savedProject(page)
  await openProjectFile(page, data)
  const restored = await frame()
  expect(restored).toMatchObject({ look: 'urban', lookStrength: 0.78 })
  expect(restored.layers.at(-1).items).toEqual(items)

  // Decode both actual downloads at the same scale. Compare each material separately
  // so a missing pattern or an invisible ink stroke cannot hide in the white page.
  const png = await exported(page, 'png')
  const svg = await exported(page, 'svg')
  const samples = await page.evaluate(
    async (urls) => {
      const canvas = document.createElement('canvas')
      canvas.width = 1200
      canvas.height = 900
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      const regions = [
        [140, 420, 240, 180],
        [480, 420, 240, 180],
        [820, 420, 240, 180],
        [100, 749, 1000, 12],
      ]
      const result = []
      for (const url of urls) {
        const image = new Image()
        image.src = url
        await image.decode()
        ctx.clearRect(0, 0, 1200, 900)
        ctx.drawImage(image, 0, 0)
        result.push(
          regions.map((region) => {
            const pixels = ctx.getImageData(...region).data
            let total = 0,
              squares = 0
            for (let i = 0; i < pixels.length; i += 4) {
              const brightness = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3
              total += brightness
              squares += brightness ** 2
            }
            const mean = (total * 4) / pixels.length
            return { mean, deviation: Math.sqrt((squares * 4) / pixels.length - mean ** 2) }
          }),
        )
      }
      return result
    },
    [
      'data:image/png;base64,' + png.toString('base64'),
      'data:image/svg+xml;base64,' + svg.toString('base64'),
    ],
  )
  for (const [i, raster] of samples[0].entries()) {
    const vector = samples[1][i]
    expect(raster.deviation).toBeGreaterThan(2)
    expect(vector.deviation).toBeGreaterThan(2)
    expect(Math.abs(raster.mean - vector.mean)).toBeLessThan(6)
  }
  await page.keyboard.press('Control+z')
  const undone = await frame()
  expect(undone.look).not.toBe('urban')
  expect(undone.layers.at(-1).items).toEqual(items)
  expect(errors).toEqual([])
})
