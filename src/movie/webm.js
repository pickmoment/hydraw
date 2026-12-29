const utf8 = new TextEncoder()
const bytes = (...values) => Uint8Array.of(...values)

function concat(parts) {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

function uint(value, width = 1) {
  const result = new Uint8Array(width)
  for (let i = width - 1; i >= 0; i--) {
    result[i] = value & 255
    value = Math.floor(value / 256)
  }
  return result
}

function ebml(id, ...parts) {
  const length = parts.reduce((sum, part) => sum + part.length, 0)
  let width = 1
  while (length >= 2 ** (7 * width) - 1) width++
  const idWidth = Math.ceil(Math.log2(id + 1) / 8)
  return concat([uint(id, idWidth), uint(length + 2 ** (7 * width), width), ...parts])
}

function opusTrack({ header, channels }) {
  const sampleRate = new DataView(new ArrayBuffer(4))
  sampleRate.setFloat32(0, 48000)
  // OpusHead stores codec delay in little-endian samples at 48 kHz.
  const delay = ((header[10] + header[11] * 256) * 1e9) / 48000
  return ebml(
    0xae,
    ebml(0xd7, bytes(2)),
    ebml(0x73c5, bytes(2)),
    ebml(0x83, bytes(2)),
    ebml(0x86, utf8.encode('A_OPUS')),
    ebml(0x63a2, header),
    ebml(0x56aa, uint(Math.round(delay), 4)),
    ebml(0x56bb, uint(80000000, 4)),
    ebml(0xe1, ebml(0xb5, new Uint8Array(sampleRate.buffer)), ebml(0x9f, bytes(channels))),
  )
}

export function webm(chunks, width, height, milliseconds, fps, audio) {
  const header = ebml(
    0x1a45dfa3,
    ebml(0x4286, bytes(1)),
    ebml(0x42f7, bytes(1)),
    ebml(0x42f2, bytes(4)),
    ebml(0x42f3, bytes(8)),
    ebml(0x4282, utf8.encode('webm')),
    ebml(0x4287, bytes(4)),
    ebml(0x4285, bytes(2)),
  )
  const duration = new DataView(new ArrayBuffer(8))
  duration.setFloat64(0, milliseconds)
  const info = ebml(
    0x1549a966,
    ebml(0x2ad7b1, uint(1000000, 3)),
    ebml(0x4489, new Uint8Array(duration.buffer)),
    ebml(0x4d80, utf8.encode('Hydraw')),
    ebml(0x5741, utf8.encode('Hydraw')),
  )
  const tracks = ebml(
    0x1654ae6b,
    ebml(
      0xae,
      ebml(0xd7, bytes(1)),
      ebml(0x73c5, bytes(1)),
      ebml(0x83, bytes(1)),
      ebml(0x9c, bytes(0)),
      ebml(0x86, utf8.encode('V_VP8')),
      ebml(0x23e383, uint(Math.round(1e9 / fps), 4)),
      ebml(0xe0, ebml(0xb0, uint(width, 2)), ebml(0xba, uint(height, 2))),
    ),
    ...(audio ? [opusTrack(audio)] : []),
  )
  // SimpleBlock timestamps are signed 16-bit offsets from the cluster time.
  const clusters = []
  let start = 0
  let blocks = []
  function finishCluster() {
    clusters.push(ebml(0x1f43b675, ebml(0xe7, uint(start, 4)), ...blocks))
  }
  const packets = audio ? [...chunks, ...audio.chunks].sort((a, b) => a.time - b.time) : chunks
  for (const chunk of packets) {
    if (!chunk.audio && chunk.key && chunk.time - start >= 30000) {
      finishCluster()
      start = chunk.time
      blocks = []
    }
    blocks.push(
      ebml(
        0xa3,
        bytes(chunk.audio ? 0x82 : 0x81),
        uint(chunk.time - start, 2),
        bytes(chunk.key ? 0x80 : 0),
        chunk.data,
      ),
    )
  }
  finishCluster()
  return [header, ebml(0x18538067, info, tracks, ...clusters)]
}
