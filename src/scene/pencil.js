// A repeatable tooth pattern shared by the live canvas and vector exports.
// Partition the tile into disjoint paths so each sample gets one alpha.
const paths = ['', '', '', '']
for (let y = 0; y < 32; y++) {
  for (let x = 0; x < 32; x++) {
    const f = Math.sin(x * 27.17 + y * 891.44) * 32809.357
    const level = Math.floor((f - Math.floor(f)) * paths.length)
    paths[level] += 'M' + x + ' ' + y + 'h1v1h-1Z'
  }
}
export function pencilTile(grain) {
  return paths.map((d, index) => ({ d, alpha: 1 - (grain * index) / 3 }))
}

export function grainPattern(id, color, grain) {
  return (
    `<pattern id="${id}" width="32" height="32" patternUnits="userSpaceOnUse">` +
    pencilTile(grain)
      .map(({ d, alpha }) => `<path d="${d}" fill="${color}" opacity="${alpha}"/>`)
      .join('') +
    '</pattern>'
  )
}
