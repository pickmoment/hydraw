// All coordinates are source pixels. Plan the strips before rasterising them so
// even a long episode never needs a canvas as tall as the whole story.
const isText = (item) => item.type === 'bubble' || item.type === 'sound'

// Masks may be concave. Treat an item corner on the boundary as visible.
function inMask(panel, x, y) {
  const u = x / panel.w,
    v = y / panel.h
  let inside = false
  for (const [i, a] of panel.shape.entries()) {
    const b = panel.shape[(i + 1) % panel.shape.length]
    const d = (b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0])
    if (Math.abs(d) < 1e-8 && (u - a[0]) * (u - b[0]) <= 0 && (v - a[1]) * (v - b[1]) <= 0) return true
    if (a[1] > v !== b[1] > v && d > 0 === b[1] > a[1]) inside = !inside
  }
  return inside
}

export function pageWarnings({ width, pages }) {
  const small = [],
    cropped = []
  for (const [index, page] of pages.entries()) {
    let tiny = false,
      cut = false
    for (const panel of page.panels) {
      for (const item of panel.items) {
        if (isText(item) && (item.fontSize * 360) / width < 12) tiny = true
        const { x, y, w, h } = item
        if (!item.overflow && (x < -1 || y < -1 || x + w > panel.w + 1 || y + h > panel.h + 1))
          cut = true
        if (
          !item.overflow &&
          panel.shape &&
          [x, x + w].some((u) => [y, y + h].some((v) => !inMask(panel, u, v)))
        )
          cut = true
        if (
          panel.x + x < -1 ||
          panel.y + y < -1 ||
          panel.x + x + w > width + 1 ||
          panel.y + y + h > page.height + 1
        )
          cut = true
      }
    }
    if (tiny) small.push(index + 1)
    if (cut) cropped.push(index + 1)
  }
  return { small, cropped }
}

// Search backwards for a gutter, then a cut clear of subjects, then one
// clear of dialogue. Overlapping boxes can push a cut further up the page.
function breakAt(start, end, spans) {
  for (const priority of [1, 2, 3]) {
    let cut = end
    for (const span of spans) {
      if (span.priority >= priority && span.start < cut && span.end > cut) cut = span.start
    }
    if (cut - start >= (end - start) * (priority === 3 ? 0.1 : 0.55)) return cut
  }
  return end
}

export function planStrips(pages, limit) {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('분할 높이를 확인해 주세요.')
  const spans = [],
    rows = []
  let total = 0
  for (const [index, page] of pages.entries()) {
    const bottom = total + page.height
    rows.push({ top: total, bottom, index })
    for (const panel of page.panels) {
      const top = total + panel.y
      const border = (page.border ?? 0) / 2
      spans.push({
        start: Math.floor(top - border),
        end: Math.ceil(top + panel.h + border),
        priority: 1,
      })
      for (const item of panel.items) {
        if (!isText(item) && !['actor', 'image', 'drawing'].includes(item.type)) continue
        const y = top + item.y
        spans.push({
          start: Math.floor(Math.max(total, y - 4)),
          end: Math.ceil(Math.min(bottom, y + item.h + 4)),
          priority: isText(item) ? 3 : 2,
        })
      }
    }
    total = bottom + (index === pages.length - 1 ? 0 : Math.round(page.gap || 0))
  }
  spans.sort((a, b) => b.start - a.start)
  const strips = []
  let from = 0,
    first = 0
  while (from < total) {
    const to = from + limit >= total ? total : breakAt(from, from + limit, spans)
    const pieces = []
    while (first < rows.length && rows[first].bottom <= from) first++
    for (let i = first; i < rows.length && rows[i].top < to; i++) {
      const { top, bottom, index } = rows[i]
      const y = Math.max(from, top)
      pieces.push({ index, sy: y - top, dy: y - from, height: Math.min(to, bottom) - y })
    }
    strips.push({ height: to - from, pieces })
    from = to
  }
  return strips
}

const encoder = new TextEncoder()
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0)
  return n
})

// Store already compressed images directly in a classic ZIP. Each image is
// read once for its checksum and shared by reference in the resulting Blob.
export async function imageZip(images) {
  const files = [],
    directory = []
  let offset = 0,
    directorySize = 0
  for (const { name, blob } of images) {
    const filename = encoder.encode(name)
    const header = new DataView(new ArrayBuffer(30))
    header.setUint32(0, 0x04034b50, true)
    header.setUint16(4, 20, true)
    header.setUint16(6, 0x800, true) // UTF-8
    header.setUint16(12, 33, true) // 1980-01-01
    let crc = 0xffffffff
    const bytes = new Uint8Array(await blob.arrayBuffer())
    for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 255]
    header.setUint32(14, ~crc, true)
    header.setUint32(18, blob.size, true)
    header.setUint32(22, blob.size, true)
    header.setUint16(26, filename.length, true)
    files.push(header, filename, blob)

    const entry = new DataView(new ArrayBuffer(46))
    entry.setUint32(0, 0x02014b50, true)
    entry.setUint16(4, 20, true)
    new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(header.buffer, 4))
    entry.setUint32(42, offset, true)
    directory.push(entry, filename)
    directorySize += 46 + filename.length
    offset += 30 + filename.length + blob.size
  }
  if (images.length > 65535 || offset + directorySize > 0xffffffff) throw new RangeError('ZIP 크기 초과')
  const footer = new DataView(new ArrayBuffer(22))
  footer.setUint32(0, 0x06054b50, true)
  footer.setUint16(8, images.length, true)
  footer.setUint16(10, images.length, true)
  footer.setUint32(12, directorySize, true)
  footer.setUint32(16, offset, true)
  return new Blob([...files, ...directory, footer], { type: 'application/zip' })
}

// Each page embeds a canvas JPEG unchanged. Keep PDF syntax ASCII so stream
// lengths and xref offsets count bytes even when the comic text is Korean.
export function imagePdf(images) {
  const parts = [],
    offsets = [0]
  let size = 0
  function append(part) {
    parts.push(part)
    size += part.size ?? part.length
  }
  function object(id, body, data) {
    offsets[id] = size
    append(id + ' 0 obj\n<< ' + body)
    if (data) {
      append(' /Length ' + (data.size ?? data.length) + ' >>\nstream\n')
      append(data)
      append('\nendstream')
    } else append(' >>')
    append('\nendobj\n')
  }
  append('%PDF-1.4\n')
  object(1, '/Type /Catalog /Pages 2 0 R')
  const kids = images.map((_, i) => 3 + 3 * i + ' 0 R').join(' ')
  object(2, `/Type /Pages /Kids [${kids}] /Count ${images.length}`)
  images.forEach(({ blob, width, height }, i) => {
    const id = 3 + 3 * i
    object(
      id,
      `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R`,
    )
    object(
      id + 1,
      `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,
      blob,
    )
    object(id + 2, '', `q ${width} 0 0 ${height} 0 0 cm /Im Do Q`)
  })
  const xref = size
  append('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n')
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, '0') + ' 00000 n \n')
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}
