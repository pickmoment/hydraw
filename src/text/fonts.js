import { catalog } from './catalog.js'
import { read, write } from './font-cache.js'

const fonts = new Map(catalog.map((font) => [font.id, font]))
const fallback = fonts.get('noto')
const missing = '원래 글꼴 파일을 추가하면 다시 편집할 수 있어요.'
const offline = '웹 글꼴을 불러올 수 없어요. 연결을 확인하거나 기본 글꼴을 선택해 주세요.'
export const listFonts = () => [...fonts.values()]
export async function initFonts() {
  const names = await read('names').catch(() => [])
  for (const font of names) fonts.set(font.id, font)
}

const pending = new Map()
// Preview, typing and commit can request the same subset concurrently.
function once(key, load) {
  if (!pending.has(key)) {
    const task = load().catch((error) => {
      pending.delete(key)
      throw error
    })
    pending.set(key, task)
  }
  return pending.get(key)
}

export async function importFont(file) {
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw Error('TTF, OTF, WOFF, WOFF2 파일을 선택해 주세요.')
  const bytes = await file.arrayBuffer()
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  const id = 'local-' + Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
  const font = {
    id,
    name: file.name.replace(/\.[^.]+$/, ''),
    weights: [400],
    category: '내 글꼴',
    source: 'local',
  }
  await register(id, bytes, 400)
  try {
    await write([
      ['names', id, font],
      ['files', id, bytes],
    ])
  } catch {
    throw Error('글꼴을 보관할 공간과 브라우저 저장 권한을 확인해 주세요.')
  }
  fonts.set(id, font)
  return id
}

// Reuse Vite's existing CSS URLs. These are relative to a stylesheet in the
// web build and inline data URLs in Hydraw.html. Importing files again would
// duplicate every font in the offline HTML.
function descriptors(sheet, family) {
  const result = []
  for (const rule of sheet.cssRules) {
    if (rule.type !== CSSRule.FONT_FACE_RULE) continue
    const prop = (name) => rule.style.getPropertyValue(name)
    if (family && prop('font-family').replace(/['"]/g, '') !== family) continue
    const src = prop('src').match(/url\(["']?([^"')]+)["']?\)/)?.[1]
    if (!src) continue
    const url = new URL(src, sheet.href || document.baseURI)
    if (!family && url.origin !== 'https://fonts.gstatic.com') continue
    const unicodeRange = prop('unicode-range') || 'U+0-10FFFF'
    const ranges = Array.from(
      unicodeRange.matchAll(/U\+([\da-f?]+)(?:-([\da-f]+))?/gi),
      ([, start, end]) => [
        parseInt(start.replaceAll('?', '0'), 16),
        parseInt(end ?? start.replaceAll('?', 'f'), 16),
      ],
    )
    result.push({ url: url.href, unicodeRange, ranges })
  }
  return result
}

async function download(url) {
  const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw Error(offline)
  return response
}

async function cached(key, load) {
  const saved = await read('web', key).catch(() => null)
  if (saved) return saved
  try {
    const data = await load()
    await write([['web', key, data]]).catch(() => {})
    return data
  } catch {
    throw Error(offline)
  }
}

function subsets(font, weight) {
  const builtin = font.source === 'builtin'
  const key = builtin ? font.id : font.id + '-' + weight
  return once('css-' + key, async () => {
    let faces
    if (builtin) {
      faces = Array.from(document.styleSheets).flatMap((sheet) => {
        if (sheet.href && new URL(sheet.href).origin !== location.origin) return []
        return descriptors(sheet, font.family)
      })
    } else {
      faces = await cached('css-' + key, async () => {
        const params = new URLSearchParams({ family: font.family + ':wght@' + weight })
        const css = await (await download('https://fonts.googleapis.com/css2?' + params)).text()
        const sheet = new CSSStyleSheet()
        sheet.replaceSync(css)
        const entries = descriptors(sheet)
        if (!entries.length) throw Error(offline)
        return entries
      })
    }
    if (!faces.length) throw Error('기본 글꼴을 찾을 수 없어요.')
    // CSS uses the last declared matching face first.
    return faces.reverse().map((face, i) => ({ ...face, key: key + '-' + i }))
  })
}

async function sources(font, value, weight) {
  if (font.source === 'local') {
    const key = font.id
    const bytes = await once(key, async () => {
      const file = await read('files', key)
      if (!file) throw Error(missing)
      return file
    })
    return [{ key, bytes }]
  }
  const faces = await subsets(font, weight)
  const points = Array.from(new Set(value.normalize('NFC')), (char) => char.codePointAt(0))
  return Promise.all(
    faces
      .filter(({ ranges }) => ranges.some(([a, b]) => points.some((point) => point >= a && point <= b)))
      .map(async ({ key, url, unicodeRange }) => {
        const bytes = await once(key, async () => {
          const load = async () => (await download(url)).arrayBuffer()
          return font.source === 'web' ? cached(url, load) : load()
        })
        return { key, bytes, unicodeRange }
      }),
  )
}

export async function fontSources(fontId, value, weight) {
  const font = fonts.get(fontId)
  if (!font) throw Error(missing)
  const selected = await sources(font, value, weight)
  return font === fallback ? selected : selected.concat(await sources(fallback, value, weight))
}

function register(key, bytes, weight, family = key, unicodeRange) {
  return once('face-' + key, async () => {
    try {
      const face = new FontFace(family, bytes, { weight: String(weight), unicodeRange })
      document.fonts.add(await face.load())
    } catch {
      throw Error('이 글꼴을 읽을 수 없어요. 다른 파일이나 글꼴을 선택해 주세요.')
    }
  })
}

export async function prepareFont(fontId, value, weight) {
  const font = fonts.get(fontId)
  if (!font) throw Error(missing)
  const sample = value || '가A'
  const builtin = font.source === 'builtin'
  const family = builtin ? font.family : font.id
  if (builtin) {
    await document.fonts.load(weight + ' 32px "' + family + '"', sample)
  } else {
    const entries = await sources(font, sample, weight)
    await Promise.all(
      entries.map(({ key, bytes, unicodeRange }) => register(key, bytes, weight, family, unicodeRange)),
    )
  }
  return font === fallback
    ? '"' + family + '", sans-serif'
    : '"' + family + '", "' + fallback.family + '", sans-serif'
}
