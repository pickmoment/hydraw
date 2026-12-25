// The preview's surface and hit areas share one depth buffer. All linework
// and all exported guides stay in continuous vector coordinates.
const width = 600,
  height = 500
let context
function canvas() {
  if (!context && typeof document !== 'undefined') {
    const c = document.createElement('canvas')
    c.width = width
    c.height = height
    context = c.getContext('2d')
  }
  return context
}

function ramp(strong, selected) {
  const dark = selected ? [119, 121, 189] : strong ? [78, 77, 90] : [154, 151, 160]
  const mid = selected ? [201, 202, 249] : strong ? [175, 167, 168] : [220, 215, 211]
  const bright = selected ? [251, 250, 255] : [255, 253, 246]
  return Array.from({ length: 256 }, (_, i) => {
    const t = i / 127.5 - 1
    const level = strong ? Math.min(1, Math.max(0, 0.22 + 0.85 * t)) : 0.46 + 0.54 * t
    const a = level < 0.5 ? dark : mid,
      b = level < 0.5 ? mid : bright
    const f = level < 0.5 ? level * 2 : 2 * level - 1
    return a.map((v, c) => Math.round(v + (b[c] - v) * f))
  })
}

function rasterize(t, depth, owner, index, light, protection, skin) {
  let ma, mb, mc
  if (protection) {
    const [a, c, b] = skin.faces[t.face]
    ma = skin.mask[a]
    mb = skin.mask[b]
    mc = skin.mask[c]
  }
  const start = Math.max(0, Math.ceil(t.left - 0.5)),
    end = Math.min(width - 1, t.right - 0.5)
  const first = Math.max(0, Math.ceil(t.top - 0.5)),
    last = Math.min(height - 1, t.bottom - 0.5)
  const dx = start + 0.5 - t.a[0]
  for (let y = first; y <= last; y++) {
    const dy = y + 0.5 - t.a[1]
    let u = t.ux * dx + t.uy * dy,
      v = t.vx * dx + t.vy * dy,
      z = t.a[3] + dx * t.zx + dy * t.zy
    for (let x = start, p = y * width + start; x <= end; x++, p++, u += t.ux, v += t.vx, z += t.zx) {
      if (u < -1e-8 || v < -1e-8 || u + v > 1.00000001 || z < depth[p]) continue
      depth[p] = z
      owner[p] = index
      if (protection) protection[p] = Number(ma + (mb - ma) * u + (mc - ma) * v >= 0.5)
      if (light) light[p] = (1 + t.la + (t.lb - t.la) * u + (t.lc - t.la) * v) * 127.5
    }
  }
}

export function shade(bodies, mode, selected, showMask) {
  if (!bodies.length) return ''
  const shaded = mode === 'volume' || mode === 'light'
  const ctx = shaded && canvas()
  const n = width * height
  const skin = bodies[0].item.sculpt
  const protection = showMask && skin?.mask && new Uint8Array(n)
  const owner = new Uint16Array(n),
    depth = new Float32Array(n).fill(-Infinity)
  const light = shaded && new Uint8ClampedArray(n)
  const pixels = ctx && ctx.createImageData(width, height)
  const palette = shaded && [ramp(mode === 'light', false), ramp(mode === 'light', true)]
  const colors = [null]
  for (const [i, body] of bodies.entries()) {
    for (const t of body.triangles) rasterize(t, depth, owner, i + 1, light, protection, skin)
    if (shaded) colors.push(palette[Number(selected.has(body.item.id))])
  }
  // Horizontal runs give the correct hit target even at intersections,
  // through the hole of a torus, or when the centre is behind another item.
  const runs = new Map()
  for (let y = 0; y < height; y++) {
    for (let x = 0, p = y * width; x < width;) {
      const i = owner[p]
      if (!i) {
        x++
        p++
        continue
      }
      const start = x
      const band = shaded && !ctx ? light[p] >> 3 : 0
      do {
        if (pixels) {
          const rgb = colors[i][light[p]]
          pixels.data[p * 4] = rgb[0]
          pixels.data[p * 4 + 1] = rgb[1]
          pixels.data[p * 4 + 2] = rgb[2]
          pixels.data[p * 4 + 3] = 255
        }
        x++
        p++
      } while (x < width && owner[p] === i && (ctx || !shaded || light[p] >> 3 === band))
      const key = i * 32 + band
      if (!runs.has(key)) runs.set(key, [])
      const w = x - start
      runs.get(key).push('M' + start + ' ' + y + 'h' + w + 'v1h-' + w + 'Z')
    }
  }
  let svg = ''
  if (pixels) {
    ctx.putImageData(pixels, 0, 0)
    svg = '<image width="600" height="500" pointer-events="none" href="' + ctx.canvas.toDataURL() + '"/>'
  }
  for (const [key, d] of runs) {
    const i = key >> 5
    const body = bodies[i - 1]
    const fill =
      shaded && !ctx
        ? 'rgb(' + colors[i][(key % 32) * 8 + 4].join(',') + ')'
        : shaded
          ? 'transparent'
          : selected.has(body.item.id)
            ? '#e0e1ff'
            : mode === 'xray'
              ? 'transparent'
              : '#fffefb'
    svg += '<path data-solid-id="' + body.id + '" fill="' + fill + '" d="' + d.join('') + '"/>'
  }
  // Overlay the visible pixels only. The mask never becomes sketch ink.
  if (protection) {
    const spans = []
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!protection[y * width + x]) continue
        const start = x
        while (x + 1 < width && protection[y * width + x + 1]) x++
        const w = x - start + 1
        spans.push('M' + start + ' ' + y + 'h' + w + 'v1h-' + w + 'Z')
      }
    }
    if (spans.length)
      svg +=
        '<path data-solid-protected="" pointer-events="none" fill="#007f85" fill-opacity=".55" d="' +
        spans.join('') +
        '"/>'
  }
  return svg
}
