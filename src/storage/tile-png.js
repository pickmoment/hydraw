import { zlibSync, unzlibSync } from 'fflate'

// Studio tiles use one RGBA8 IDAT with unfiltered rows. This keeps a local
// change local, including the 16-bit relief packed into the second half.
const prefix = 'data:image/png;base64,'
const signature = [137, 80, 78, 71, 13, 10, 26, 10]
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0)
  return n
})
function crc(bytes) {
  let c = -1
  for (let i = 0; i < bytes.length; i++) c = (c >>> 8) ^ crcTable[(c ^ bytes[i]) & 255]
  return ~c >>> 0
}
function base64(bytes) {
  if (bytes.toBase64) return bytes.toBase64()
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}
function decode(value) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(value)
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
}
function png(rows, width, height) {
  const compressed = zlibSync(rows, { level: 1 })
  const bytes = new Uint8Array(57 + compressed.length)
  const view = new DataView(bytes.buffer)
  bytes.set(signature)
  function chunk(start, name, size) {
    view.setUint32(start, size)
    for (let i = 0; i < 4; i++) bytes[start + 4 + i] = name.charCodeAt(i)
    view.setUint32(start + 8 + size, crc(bytes.subarray(start + 4, start + 8 + size)))
  }
  view.setUint32(16, width)
  view.setUint32(20, height)
  bytes.set([8, 6], 24)
  chunk(8, 'IHDR', 13)
  bytes.set(compressed, 41)
  chunk(33, 'IDAT', compressed.length)
  chunk(bytes.length - 12, 'IEND', 0)
  return prefix + base64(bytes)
}

export function tilePNG(pixels, width, height) {
  const stride = width * 4
  const rows = new Uint8Array((stride + 1) * height)
  for (let y = 0; y < height; y++)
    rows.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1)
  return png(rows, width, height)
}

function inflate(bytes, size) {
  const result = unzlibSync(bytes, { out: new Uint8Array(size + 1) })
  if (result.length !== size) throw Error('화실 타일 크기를 확인해 주세요.')
  return result
}

// Other PNG layouts (including older canvas encoders) remain standalone.
function read(url, width, height) {
  if (!url?.startsWith(prefix) || url.length > 500000 || width > 384 || height > 192) return
  const bytes = decode(url.slice(prefix.length))
  const view = new DataView(bytes.buffer)
  if (
    bytes.length < 63 ||
    !signature.every((b, i) => bytes[i] === b) ||
    view.getUint32(16) !== width ||
    view.getUint32(20) !== height ||
    view.getUint32(24) !== 0x08060000 ||
    bytes[28] !== 0 ||
    view.getUint32(33) !== bytes.length - 57 ||
    view.getUint32(37) !== 0x49444154
  )
    return
  const stride = width * 4 + 1
  const rows = inflate(bytes.subarray(41, bytes.length - 16), stride * height)
  for (let i = 0; i < rows.length; i += stride) if (rows[i]) return
  return rows
}

function xor(a, b) {
  for (let i = 0; i < a.length; i++) a[i] ^= b[i]
  return a
}

export function tileDelta(before, after, width, height) {
  if (after.length < 256) return
  try {
    const a = read(before, width, height)
    if (!a) return
    const b = read(after, width, height)
    if (!b) return
    const check = crc(b)
    const diff = zlibSync(xor(b, a), { level: 1 })
    if ((diff.length * 4) / 3 + 100 < after.length) return { xor: base64(diff), check }
  } catch {
    // A tile that cannot be compared is saved in full.
  }
}

export function restoreTileDelta(before, delta, width, height) {
  const a = read(before, width, height)
  if (a && typeof delta?.xor === 'string' && delta.xor.length < 500000) {
    const rows = xor(a, inflate(decode(delta.xor), a.length))
    if (crc(rows) === delta.check) return png(rows, width, height)
  }
  throw Error('화실 타일의 편집 기록을 확인해 주세요.')
}
