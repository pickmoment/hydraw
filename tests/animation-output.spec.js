import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { unzipSync } from 'fflate'
import { setup } from './canvas-helpers.js'

test('node motion opens the smile progressively in exported PNGs', async ({ page }) => {
  await setup(page, '', true)
  await page.locator('#top [data-action=animation]').click()
  await page.getByRole('button', { name: /^애니메이션 메뉴/ }).click()
  await page.locator('[data-action="animation:library"]').click()
  await page.locator('#nodeSample').click()
  await page.locator('#top .primary').click()
  const dialog = page.locator('.animation-output')
  await dialog.locator('[name=format]').selectOption('zip')
  await dialog.locator('[name=size]').selectOption('480')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    dialog.locator('[data-save]').click(),
  ])
  const frames = unzipSync(await readFile(await file.path()))
  // Measure the dark ink at the center of the mouth in the actual export.
  const heights = []
  for (const n of [1, 4, 7]) {
    const pixels = await sharp(frames['frame-000' + n + '.png'])
      .extract({ left: 240, top: 176, width: 1, height: 72 })
      .extractChannel('red')
      .raw()
      .toBuffer()
    heights.push(pixels.filter((r) => r < 100).length)
  }
  expect(heights[0]).toBeLessThan(heights[1])
  expect(heights[1]).toBeLessThan(heights[2])
})

function tone() {
  const wav = Buffer.alloc(16044)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24)
  wav.writeUInt32LE(16000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(16000, 40)
  for (let i = 0; i < 8000; i++) wav.writeInt16LE(Math.round(Math.sin(i * 0.2) * 20000), 44 + i * 2)
  return { name: 'tone.wav', mimeType: 'audio/wav', buffer: wav }
}

test('offline animation preview exports music to WebM and transparent frames to ZIP', async ({
  page,
}) => {
  await setup(page, '', true)
  await page.locator('#top [data-action=animation]').click()
  await page.getByRole('button', { name: /^애니메이션 메뉴/ }).click()
  await page.locator('[data-action="animation:library"]').click()
  await page.locator('#animationSample').click()
  await page.locator('[data-timeline=play]').click()
  const dialog = page.locator('.animation-output')
  await expect(dialog.locator('[data-play]')).toContainText('일시 정지')
  await dialog.locator('[data-settings]').click()
  await dialog.locator('[type=file]').setInputFiles(tone())
  await expect(dialog.locator('[data-music]')).toHaveText('tone.wav')
  async function save(format) {
    await dialog.locator('[name=format]').selectOption(format)
    await dialog.locator('[name=size]').selectOption('480')
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      dialog.locator('[data-save]').click(),
    ])
    expect(file.suggestedFilename()).toMatch(new RegExp('\\.' + format + '$'))
    return readFile(await file.path())
  }
  const webm = await save('webm')
  expect(webm.includes('A_OPUS')).toBe(true)
  const playback = await page.evaluate(
    async (bytes) => {
      const blob = new Blob([new Uint8Array(bytes)], { type: 'video/webm' })
      const decoded = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(
        await blob.arrayBuffer(),
      )
      const video = document.createElement('video')
      const url = URL.createObjectURL(blob)
      try {
        await new Promise((resolve, reject) => {
          video.onloadeddata = resolve
          video.onerror = reject
          video.src = url
        })
        return {
          duration: video.duration,
          width: video.videoWidth,
          audible: decoded.getChannelData(0).some((v) => Math.abs(v) > 0.1),
        }
      } finally {
        URL.revokeObjectURL(url)
      }
    },
    [...webm],
  )
  expect(playback.duration).toBeCloseTo(16 / 12, 1)
  expect(playback.width).toBe(480)
  expect(playback.audible).toBe(true)
  await dialog.locator('[name=format]').selectOption('zip')
  await dialog.locator('[data-transparent]').check()
  const zip = await save('zip')
  expect(zip.readUInt16LE(zip.length - 12)).toBe(16)
  expect(zip.includes('frame-0016.png')).toBe(true)
  const start = 30 + zip.readUInt16LE(26)
  const first = zip.subarray(start, start + zip.readUInt32LE(18))
  const data = await sharp(first).extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer()
  expect(data[3]).toBe(0)
  await dialog.locator('[data-close]').click()
  await expect(dialog).toHaveCount(0)
})
