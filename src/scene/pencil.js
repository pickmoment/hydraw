// A repeatable tooth pattern shared by the live canvas and vector exports.
// Partition the tile into disjoint paths so each sample gets one alpha.
const paths = ['', '', '', '']
const inkPaths = Array(8).fill('')
const step = (Math.PI * 2) / 32
for (let y = 0; y < 32; y++) {
  for (let x = 0; x < 32; x++) {
    const f = Math.sin(x * 27.17 + y * 891.44) * 32809.357
    const noise = f - Math.floor(f)
    const pixel = 'M' + x + ' ' + y + 'h1v1h-1Z'
    paths[Math.floor(noise * paths.length)] += pixel
    // Low frequencies pool the ink in patches. Integer cycles tile cleanly.
    const pool =
      0.5 +
      0.22 * Math.sin(step * (x + 2 * y)) +
      0.15 * Math.sin(step * (2 * x - y)) +
      0.07 * Math.cos(step * (5 * x + 3 * y)) +
      0.12 * (noise - 0.5)
    inkPaths[Math.floor(pool * inkPaths.length)] += pixel
  }
}
export function inkTexture(item) {
  return item.tip === 'fountain' || item.textureKind === 'ink'
}

export function pencilTile(grain, ink = false) {
  const tile = ink ? inkPaths : paths
  return tile.map((d, index) => ({ d, alpha: 1 - (grain * index) / (tile.length - 1) }))
}

export function grainPattern(id, color, grain, ink = false) {
  return (
    `<pattern id="${id}" width="32" height="32" patternUnits="userSpaceOnUse">` +
    pencilTile(grain, ink)
      .map(({ d, alpha }) => `<path d="${d}" fill="${color}" opacity="${alpha}"/>`)
      .join('') +
    '</pattern>'
  )
}
