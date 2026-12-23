import { create } from 'fontkit'
import decompress from 'woff2-encoder/decompress'

const decoded = new Map()

async function fontFor({ bytes }, weight) {
  let font = decoded.get(bytes)
  if (!font) {
    // fontkit applies the variable font axes to an SFNT stream. Its direct
    // WOFF2 reader gives the default outline even when a weight is requested.
    const woff2 = new DataView(bytes).getUint32(0) === 0x774f4632
    font = create(woff2 ? await decompress(bytes) : new Uint8Array(bytes))
    // Only hold on to small subsets. A full imported CJK font can be very large.
    if (bytes.byteLength < 1024 * 1024) {
      if (decoded.size >= 32) decoded.delete(decoded.keys().next().value)
      decoded.set(bytes, font)
    }
  }
  return font.variationAxes.wght ? font.getVariation({ wght: weight }) : font
}

// Keep adjacent characters from the same face together for kerning and shaping.
// Fontsource splits Hangul across many independent WOFF2 files.
function runs(text, fonts) {
  const result = []
  for (const char of text) {
    const last = result.at(-1)
    const font = /\p{Default_Ignorable_Code_Point}/u.test(char)
      ? last?.font || fonts[0]
      : fonts.find((f) => f.hasGlyphForCodePoint(char.codePointAt(0)))
    if (!font) throw Error(`‘${char}’ 문자를 지원하는 글꼴을 선택해 주세요.`)
    if (last?.font === font) last.value += char
    else result.push({ font, value: char })
  }
  return result
}

function shapeLines({ value, size, boxWidth, spacing }, fonts) {
  const lines = []
  function nextLine() {
    const line = { glyphs: [], width: 0, pen: 0 }
    lines.push(line)
    return line
  }
  for (const paragraph of value.split('\n')) {
    let line = nextLine()
    for (const { font, value } of runs(paragraph, fonts)) {
      const scale = size / font.unitsPerEm
      const { glyphs, positions } = font.layout(value, { liga: false, clig: false })
      for (const [i, glyph] of glyphs.entries()) {
        const { xOffset, yOffset, xAdvance } = positions[i]
        const advance = xAdvance * scale
        const gap = line.glyphs.length && !glyph.isMark ? spacing : 0
        // A textarea with pre-wrap hangs end-of-line spaces. Wrapping a
        // space on its own would introduce extra blank rows in narrow boxes.
        const space = glyph.codePoints[0] === 32
        let x = line.pen + gap
        if (boxWidth && !space && line.width && advance > 0 && x + advance > boxWidth) {
          line = nextLine()
          x = 0
        }
        line.glyphs.push({ glyph, scale, x: x + xOffset * scale, y: -yOffset * scale })
        line.pen = x + advance
        if (!boxWidth || !space) line.width = Math.max(line.width, line.pen)
      }
    }
  }
  return lines
}

export async function layoutText(spec, sources) {
  const { weight, size, lineHeight, align, boxWidth } = spec
  const fonts = await Promise.all(sources.map((source) => fontFor(source, weight))).catch((cause) => {
    throw Error('이 글꼴의 윤곽선을 읽을 수 없어요. 다른 글꼴을 선택해 주세요.', { cause })
  })
  const first = fonts[0]
  if (!first) throw Error('사용할 수 있는 글꼴이 없어요.')
  const lines = shapeLines(spec, fonts)
  const width = boxWidth || Math.max(1, ...lines.map((line) => line.width))
  const row = size * lineHeight
  const baseline = (row + ((first.ascent + first.descent) * size) / first.unitsPerEm) / 2
  const parts = []
  for (const [index, line] of lines.entries()) {
    const inset = (width - line.width) * (align === 'center' ? 0.5 : align === 'right' ? 1 : 0)
    for (const { glyph, scale, x, y } of line.glyphs) {
      if (!glyph.path.commands.length) continue
      // One compound path per glyph keeps its counters (e.g. ㅇ, B) intact.
      const d = glyph.path.transform(scale, 0, 0, -scale, inset + x, baseline + index * row + y).toSVG()
      if (!d.startsWith('M') || /NaN|Infinity/.test(d)) throw Error('글자 윤곽선을 읽을 수 없어요.')
      parts.push(d)
    }
  }
  if (!parts.length) throw Error('보이는 글자를 입력해 주세요.')
  return { d: parts.join(''), parts, width, height: lines.length * row }
}
