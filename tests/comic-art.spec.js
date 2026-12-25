import { test, expect } from '@playwright/test'

test('comic art controls produce distinct, stable Canvas artwork without changing the caller transform', async ({
  page,
}, testInfo) => {
  // Exercise the source module in a browser without relying on hashed bundle names.
  await page.route('http://art.local/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<canvas width="1000" height="1580"></canvas>',
      })
    if (/^\/art[\w-]*\.js$/.test(path))
      return route.fulfill({ path: 'src/comic' + path, contentType: 'text/javascript' })
    return route.abort()
  })
  await page.goto('http://art.local/')
  const report = await page.evaluate(async () => {
    const { artControls, artDefaults, drawArt } = await import('/art.js')
    const sheet = document.querySelector('canvas').getContext('2d')
    const tile = document.createElement('canvas')
    tile.width = 160
    tile.height = 180
    const ctx = tile.getContext('2d', { willReadFrequently: true })
    const result = []
    const render = (item) => {
      ctx.clearRect(0, 0, 160, 180)
      ctx.save()
      ctx.translate(2, 2)
      drawArt(ctx, { ...item, w: 156, h: 176 })
      if (ctx.getTransform().e !== 2 || ctx.globalAlpha !== 1) throw Error('Leaked canvas state')
      ctx.restore()
      return tile.toDataURL()
    }
    const blank = tile.toDataURL()
    let count = 0
    for (const [type, name] of [
      ['actor', '캐릭터'],
      ['actor', '자세'],
      ['actor', '표정'],
      ['actor', '얼굴형'],
      ['actor', '기본 입'],
      ['actor', '비율'],
      ['background', '장소'],
      ['effect', '효과'],
    ]) {
      const base = artDefaults(type)
      if (name === '비율')
        Object.assign(base, { species: '사람', fur: '#ffd4b5', armL: 46, legR: 14, tilt: 8 })
      let patch
      const controls = artControls(base, (fields) => (patch = fields))
      const picker = controls.querySelector('select[aria-label="' + name + '"]')
      const unique = new Set()
      for (const option of picker.options) {
        picker.value = option.value
        picker.dispatchEvent(new Event('change'))
        const item = { ...base, ...patch }
        const before = render(item)
        if (before === blank || before !== render(item)) throw Error(option.value)
        unique.add(before)
        sheet.drawImage(tile, (count % 7) * 140, Math.floor(count / 7) * 157, 140, 157)
        count++
      }
      result.push([name, unique.size, picker.options.length])
    }
    const actor = artDefaults('actor')
    const standing = render(actor)
    for (const key of ['armL', 'armR', 'tilt', 'legL', 'legR']) {
      if (render({ ...actor, [key]: 20 }) === standing) throw Error(key + ' did not affect pose')
    }
    const { photoStyle } = await import('/art-photo.js')
    const input = document.createElement('canvas')
    input.width = 2010
    input.height = 30
    const src = input.getContext('2d')
    src.fillStyle = 'rgba(90,130,240,0.5)'
    src.fillRect(0, 0, 1000, 30)
    const image = new Image()
    image.src = input.toDataURL()
    await image.decode()
    for (const mode of ['toon', 'line']) {
      const converted = photoStyle(image, mode)
      if (converted.width !== 2010 || converted.height !== 30) throw Error('Unexpected photo bounds')
      const output = converted.getContext('2d')
      if (
        output.getImageData(20, 2, 1, 1).data[3] !== 128 ||
        output.getImageData(1800, 2, 1, 1).data[3] !== 0
      )
        throw Error('Photo opacity changed')
    }
    return result
  })
  await page.locator('canvas').screenshot({ path: testInfo.outputPath('art.png') })
  for (const [name, actual, total] of report) expect(actual, name).toBe(total)
})
