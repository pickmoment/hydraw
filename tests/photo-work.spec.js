import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { downloadText, openProjectFile, savedProject, setup } from './canvas-helpers.js'

const red = [226, 29, 56]
const white = [255, 255, 255]
const action = (page, name) => page.locator(`[data-action="${name}"]`).first().click()

const center = (canvas) =>
  canvas.evaluate((c) =>
    Array.from(c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data).slice(0, 3),
  )

async function addPhoto(page, workOnly = false) {
  const buffer = await sharp({ create: { width: 20, height: 12, channels: 3, background: '#e21d38' } })
    .png()
    .toBuffer()
  await page.locator('#top .title').click()
  await page.locator('#panel').getByRole('button', { name: '삽입', exact: true }).click()
  if (workOnly) await page.getByRole('checkbox', { name: '사진을 작업용으로만 추가' }).check()
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: '사진 밑그림 추가' }).click(),
  ])
  await chooser.setFiles({ name: 'photo.png', mimeType: 'image/png', buffer })
  await expect.poll(() => center(page.locator('#art'))).toEqual(red)
}

async function saveSVG(page) {
  await action(page, 'panel:export')
  return downloadText(page, () => action(page, 'svg'))
}

test('photo-work mode is undoable and applies to PNG, SVG, replay history and WebM', async ({
  page,
}) => {
  await setup(page)
  await addPhoto(page)
  expect(await saveSVG(page)).toContain('<image ')
  await page.locator('#side .layer-button').click()
  await page.getByRole('button', { name: '사진 밑그림', exact: true }).click()
  const mode = page.getByRole('button', { name: '사진을 작업용으로만 보기' })
  await expect(mode).toHaveAttribute('aria-pressed', 'false')
  await mode.click()
  await expect(mode).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Control+z')
  await expect(mode).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Control+Shift+z')
  await expect(mode).toHaveAttribute('aria-pressed', 'true')
  expect(await center(page.locator('#art'))).toEqual(red)

  const { data, layers } = await savedProject(page)
  await expect(page.locator('#toast')).toContainText('사진도 함께 전달돼요')
  const { raster } = layers[0].items[0]
  expect(layers[0].items[0].workOnly).toBe(true)
  await openProjectFile(page, data)
  await expect.poll(() => center(page.locator('#art'))).toEqual(red)
  expect(await saveSVG(page)).not.toContain(raster)

  await action(page, 'panel:export')
  await page.locator('#scale').selectOption('1')
  const [png] = await Promise.all([page.waitForEvent('download'), action(page, 'png')])
  const pixel = await sharp(await png.path())
    .extract({ left: 600, top: 450, width: 1, height: 1 })
    .removeAlpha()
    .raw()
    .toBuffer()
  expect([...pixel]).toEqual(white)

  await action(page, 'movie')
  const movie = page.locator('#movie')
  const seek = page.locator('#movie-seek')
  await expect(movie).toBeVisible()
  for (const value of [250, 450, 650, 1000]) {
    await seek.evaluate((slider, position) => {
      slider.value = position
      slider.dispatchEvent(new Event('input'))
    }, value)
    expect(await center(movie)).toEqual(white)
  }
  const [video] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#movie-export').click(),
  ])
  expect(video.suggestedFilename()).toMatch(/\.webm$/)
  const frames = await page.evaluate(
    async (data) => {
      const video = document.createElement('video')
      video.width = 40
      video.muted = true
      document.querySelector('#modal').append(video)
      const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: 'video/webm' }))
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      let count = 0
      let redFrames = 0
      const done = new Promise((resolve, reject) => {
        video.onended = () => resolve({ count, redFrames })
        video.onerror = () => reject(Error(video.error.message))
      })
      function sample() {
        ctx.drawImage(video, video.videoWidth / 2, video.videoHeight / 2, 1, 1, 0, 0, 1, 1)
        const [r, g] = ctx.getImageData(0, 0, 1, 1).data
        if (r - g > 90) redFrames++
        count++
        video.requestVideoFrameCallback(sample)
      }
      try {
        video.src = url
        video.requestVideoFrameCallback(sample)
        await video.play()
        return await done
      } finally {
        video.remove()
        URL.revokeObjectURL(url)
      }
    },
    [...(await readFile(await video.path()))],
  )
  expect(frames.count).toBeGreaterThan(3)
  expect(frames.redFrames).toBe(0)
})

test('photo-work import option and layer setting are usable offline on a narrow screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page, '', true)
  await addPhoto(page, true)
  const { layers } = await savedProject(page)
  expect(layers[0].items[0].workOnly).toBe(true)
  expect(await saveSVG(page)).not.toContain('<image ')

  await expect(page.locator('#status')).toHaveAttribute('title', /저장됨/)
  await page.reload()
  await expect.poll(() => center(page.locator('#art'))).toEqual(red)
  await page.locator('#side .layer-button').click()
  await page.getByRole('button', { name: '사진 밑그림 · 작업용', exact: true }).click()
  const mode = page.getByRole('button', { name: '사진을 작업용으로만 보기' })
  await expect(mode).toHaveAttribute('aria-pressed', 'true')
  await mode.click()
  await expect(mode).toHaveAttribute('aria-pressed', 'false')
  expect(await saveSVG(page)).toContain(layers[0].items[0].raster)
})
