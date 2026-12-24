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

// These 32-unit tiles are shared by the canvas and portable SVG patterns.
export const fillTiles = {
  paper: paths.map((d, i) => ({
    d,
    color: i < 2 ? '#fff' : '#171329',
    alpha: [0.5, 0.18, 0.12, 0.32][i],
  })),
  dots: [
    {
      d: Array.from({ length: 16 }, (_, i) => {
        const x = 4 + (i % 4) * 8,
          y = 4 + Math.floor(i / 4) * 8
        return `M${x - 1.6} ${y}a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z`
      }).join(''),
      color: '#16152d',
      alpha: 0.75,
    },
  ],
  hatch: [
    {
      d: Array.from({ length: 9 }, (_, i) => `M${i * 8 - 32} 32l32 -32h2l-32 32Z`).join(''),
      color: '#171329',
      alpha: 0.64,
    },
  ],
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
