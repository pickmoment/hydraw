// Work at a consistent detail level for everything from phone photos to tiny
// imported objects. The returned canvas always uses the source's full bounds.
export function photoStyle(image, mode) {
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  const ratio = Math.min(1, 1800 / Math.max(width, height))
  const tile = document.createElement('canvas')
  const w = (tile.width = Math.max(1, Math.round(width * ratio)))
  const h = (tile.height = Math.max(1, Math.round(height * ratio)))
  const ctx = tile.getContext('2d', { willReadFrequently: true })
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, w, h)
  const pixels = ctx.getImageData(0, 0, w, h)
  inkPixels(pixels.data, w, h, mode)
  // Apply the original alpha channel exactly once after resampling.
  if (ratio < 1) for (let k = 3; k < pixels.data.length; k += 4) pixels.data[k] = 255
  ctx.putImageData(pixels, 0, 0)
  if (ratio === 1) return tile
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const output = canvas.getContext('2d')
  output.drawImage(tile, 0, 0, width, height)
  output.globalCompositeOperation = 'destination-in'
  output.drawImage(image, 0, 0)
  output.globalCompositeOperation = 'source-over'
  return canvas
}

// A small binomial filter suppresses camera noise before detecting contours.
// Clamping the taps at each row boundary prevents a seam at the image edges.
function soften(data, w, h) {
  const row = w * 4
  const horizontal = new Uint8ClampedArray(data.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * row + x * 4
      const left = x ? i - 4 : i,
        right = x + 1 < w ? i + 4 : i
      for (let c = 0; c < 3; c++) {
        horizontal[i + c] = (data[left + c] + 2 * data[i + c] + data[right + c]) / 4
      }
    }
  }
  const light = new Uint8Array(w * h)
  for (let i = 0; i < data.length; i += 4) {
    const up = i >= row ? i - row : i,
      down = i + row < data.length ? i + row : i
    for (let c = 0; c < 3; c++) {
      data[i + c] = (horizontal[up + c] + 2 * horizontal[i + c] + horizontal[down + c]) / 4
    }
    light[i / 4] = (data[i] * 54 + data[i + 1] * 183 + data[i + 2] * 19) >> 8
  }
  return light
}

export function inkPixels(data, w, h, mode) {
  const light = soften(data, w, h)
  const line = mode === 'line'
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        k = 4 * i
      if (!data[k + 3]) continue
      const l = x ? i - 1 : i,
        r = x + 1 < w ? i + 1 : i
      const up = y ? -w : 0,
        down = y + 1 < h ? w : 0
      // Sobel shading tapers at weak edges to avoid speckling large flat areas.
      const dx =
        light[r + up] + 2 * light[r] + light[r + down] - light[l + up] - 2 * light[l] - light[l + down]
      const dy =
        light[l + down] +
        2 * light[i + down] +
        light[r + down] -
        light[l + up] -
        2 * light[i + up] -
        light[r + up]
      const ink = Math.min(1, Math.max(0, (Math.sqrt(dx * dx + dy * dy) - 65) / 145))
      const tone = Math.round(light[i] / 32) * 32
      for (let channel = 0; channel < 3; channel++) {
        const value = line ? 255 : tone + (data[k + channel] - light[i]) * 1.16
        const black = line ? 29 : channel === 2 ? 54 : 40
        data[k + channel] = value + (black - value) * ink
      }
    }
  }
}
