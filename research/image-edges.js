import { reducePoints, pos } from '../src/geometry/common.js'

// Trace interfaces once, including transparent holes. A path stops at every
// junction so adjacent faces keep exactly the same endpoints after reduction.
export function sharedEdges(labels, width, height, margin = 0) {
  const stride = width + 1
  const links = new Map()
  const connect = (a, b) => {
    if (!links.has(a)) links.set(a, new Set())
    links.get(a).add(b)
  }
  const edge = (a, b) => {
    connect(a, b)
    connect(b, a)
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x,
        v = y * stride + x
      const label = labels[i]
      if (label !== (x ? labels[i - 1] : 0)) edge(v, v + stride)
      if (label !== (y ? labels[i - width] : 0)) edge(v, v + 1)
      if (label && x === width - 1) edge(v + 1, v + stride + 1)
      if (label && y === height - 1) edge(v + stride, v + stride + 1)
    }
  }
  const junctions = new Set()
  for (const [v, next] of links) if (next.size !== 2) junctions.add(v)
  const point = (v) => ({ x: (v % stride) + margin, y: Math.floor(v / stride) + margin })
  const paths = []
  function consume(start) {
    while (links.get(start).size) {
      let v = start
      const chain = [point(v)]
      do {
        const next = links.get(v).values().next().value
        links.get(v).delete(next)
        links.get(next).delete(v)
        v = next
        chain.push(point(v))
      } while (v !== start && !junctions.has(v))
      const closed = v === start
      // Below half a pixel preserves the pixel-centre side on a unit grid.
      const reduced = reducePoints(chain, 0.48)
      if (closed) reduced.pop()
      paths.push('M' + reduced.map(pos).join('L') + (closed ? 'Z' : ''))
    }
  }
  for (const v of junctions) consume(v)
  for (const v of links.keys()) consume(v)
  return paths
}
