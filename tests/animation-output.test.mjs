import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { gifSequence } from '../src/animation/output-files.js'
import { webm } from '../src/movie/webm.js'

test('GIF preserves frame order, loop mode and timing at fractional frame delays', async () => {
  for (const [fps, loop] of [
    [6, false],
    [24, true],
  ]) {
    const gif = gifSequence(fps, loop)
    for (let i = 0; i < fps; i++) {
      gif.add({ data: Uint8ClampedArray.of(i * 10, 0, 0, 255), width: 1, height: 1 })
    }
    const file = Buffer.from(await gif.finish().arrayBuffer())
    const image = sharp(file, { animated: true })
    const info = await image.metadata()
    assert.equal(info.pages, fps)
    assert.equal(
      info.delay.reduce((a, b) => a + b),
      1000,
    )
    assert.equal(file.includes('NETSCAPE2.0'), loop)
    const pixels = await image.removeAlpha().raw().toBuffer()
    for (let i = 0; i < fps; i++) assert.equal(pixels[i * 3], i * 10)
  }
})

test('reusing GIF palettes on holds preserves all frames and fractional delays byte-for-byte', async () => {
  const full = gifSequence(24, true),
    cached = gifSequence(24, true)
  for (let i = 0; i < 24; i++) {
    const image = { data: Uint8ClampedArray.of(i < 12 ? 50 : 180, 0, 0, 255), width: 1, height: 1 }
    full.add(image)
    if (i % 12) cached.repeat()
    else cached.add(image)
  }
  assert.deepEqual(await cached.finish().arrayBuffer(), await full.finish().arrayBuffer())
})

test('long WebM timelines restart signed 16-bit block timecodes on key frames', () => {
  const chunks = Array.from({ length: 600 }, (_, i) => ({
    time: Math.round((i * 1000) / 6),
    key: i % 12 === 0,
    data: Uint8Array.of(0),
  }))
  const file = Buffer.concat(webm(chunks, 640, 480, 100000, 6))
  const cluster = Buffer.from([0x1f, 0x43, 0xb6, 0x75])
  let pos = file.indexOf(cluster)
  const times = []
  while (pos !== -1) {
    pos = file.indexOf(Buffer.from([0xe7, 0x84]), pos)
    assert.ok(pos >= 0)
    times.push(file.readUInt32BE(pos + 2))
    assert.equal(file.readInt16BE(pos + 9), 0)
    pos = file.indexOf(cluster, pos)
  }
  assert.deepEqual(times, [0, 30000, 60000, 90000])
})
