// Optional maintenance task for changes to the web catalog. Regular builds
// use the checked-in bitmap and do not contact Google Fonts.
import { chromium } from 'playwright'
import sharp from 'sharp'
import { catalog } from '../src/text/catalog.js'

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  const fonts = catalog.filter((f) => f.source === 'web')
  const png = await page.evaluate(async (fonts) => {
    const canvas = document.createElement('canvas')
    canvas.width = 104
    canvas.height = 64 * fonts.length
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#292f44'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    async function draw({ category, family, weights }, index) {
      const text = category.startsWith('영문') ? 'Aa' : '가나'
      const weight = weights.includes(400) ? 400 : weights[0]
      const params = new URLSearchParams({ family: family + ':wght@' + weight, text })
      const response = await fetch('https://fonts.googleapis.com/css2?' + params)
      const css = await response.text()
      const url = css.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/)?.[1]
      if (!url) throw Error('Missing font ' + family)
      const face = new FontFace('Sample' + index, 'url("' + url + '")')
      document.fonts.add(await face.load())
      ctx.font = '43px Sample' + index
      const m = ctx.measureText(text)
      if (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent > 58)
        throw Error('Tall sample ' + family)
      const baseline = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
      ctx.fillText(text, 52, 64 * index + 32 + baseline, 98)
    }
    for (let start = 0; start < fonts.length; start += 6)
      await Promise.all(fonts.slice(start, start + 6).map((f, i) => draw(f, start + i)))
    return canvas.toDataURL().split(',')[1]
  }, fonts)
  const info = await sharp(Buffer.from(png, 'base64'))
    .webp({ lossless: true })
    .toFile('src/ui/font-samples.webp')
  console.log(fonts.length + ' samples, ' + info.size + ' bytes')
} finally {
  await browser.close()
}
