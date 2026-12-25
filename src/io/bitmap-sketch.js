import { pos, reducePoints } from '../geometry/common.js'

// Eight compass directions, clockwise from east. The reverse direction is d ^ 4.
const steps = (w) => [1, w + 1, w, w - 1, -1, -w - 1, -w, 1 - w]
const first = (bits) => 31 - Math.clz32(bits & -bits)
const degree = new Uint8Array(256)
for (let i = 1; i < 256; i++) degree[i] = degree[i >> 1] + (i & 1)

// A shortcut must cut exactly the same links between adjacent pixel centres
// as the original staircase. Bound the signed distance at every turn. For
// each horizontal unit step, averaging the two endpoint errors then puts
// the new crossing strictly within half a pixel of the old one (and vice
// versa for vertical steps). Reject ties, keeping the original turns.
function sameCuts(points, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y
  const limit = (Math.abs(dx) + Math.abs(dy)) / 2
  for (let i = a.index + 1; i < b.index; i++) {
    const p = points[i]
    if (Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) >= limit) return false
  }
  return true
}

// Consume each undirected edge once. Retain the original degrees so that
// meeting a partially consumed junction still ends a path at the exact node.
function traceGraph(links, stride, ink = false) {
  const offsets = steps(stride)
  const pending = links.slice()
  const paths = []
  let vertices = 0
  function consume(start) {
    const path = []
    let points = []
    function turn(i) {
      const offset = ink ? -0.5 : 0 // Ink pixels have a one-pixel clear border.
      points.push({ x: (i % stride) + offset, y: Math.floor(i / stride) + offset, index: points.length })
    }
    function append(p) {
      // Refuse pathological scans as a whole. Dropping part of a boundary
      // would silently merge adjacent paintable regions.
      if (++vertices > 200000 || paths.length >= 32768) throw new RangeError('Too many sketch edges')
      path.push(pos(p))
    }
    function flush() {
      const simple = reducePoints(points, 0.6)
      for (let k = 1; k < simple.length; k++) {
        const a = simple[k - 1],
          b = simple[k]
        if (!ink && !sameCuts(points, a, b))
          for (let j = a.index + 1; j < b.index; j++) append(points[j])
        append(b)
      }
      points = []
    }
    let i = start
    turn(i)
    append(points[0])
    do {
      const d = first(pending[i])
      pending[i] ^= 1 << d
      i += offsets[d]
      pending[i] ^= 1 << (d ^ 4)
      if (i === start || degree[links[i]] !== 2) break
      if (pending[i] === 1 << d) continue
      turn(i)
      // Bound simplification time even for long, adversarial zigzags.
      if (points.length === 256) {
        flush()
        turn(i)
      }
    } while (true)
    turn(i)
    flush()
    if (i === start) path.pop()
    paths.push('M' + path.join('L') + (i === start ? 'Z' : ''))
  }
  for (let i = 0; i < links.length; i++) if (degree[links[i]] !== 2) while (pending[i]) consume(i)
  // Only closed cycles without junctions remain.
  for (let i = 0; i < links.length; i++) if (pending[i]) consume(i)
  return paths
}

export function sharedEdges(labels, width, height) {
  const stride = width + 1
  const links = new Uint8Array(stride * (height + 1))
  // Compare once across each grid edge. Outside the image is transparent,
  // just like label zero inside a hole.
  for (let y = 0; y <= height; y++) {
    for (let x = 0; x <= width; x++) {
      const i = y * width + x,
        v = y * stride + x
      const color = x < width && y < height ? labels[i] : 0
      if (x < width && color !== (y ? labels[i - width] : 0)) {
        links[v] |= 1
        links[v + 1] |= 16
      }
      if (y < height && color !== (x ? labels[i - 1] : 0)) {
        links[v] |= 4
        links[v + stride] |= 64
      }
    }
  }
  return traceGraph(links, stride)
}

// Use eight neighbours for the scan so a one-pixel diagonal is one stroke.
function removeDust(mask, offsets, queue, minArea) {
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1) continue
    mask[start] = 2
    queue[0] = start
    let n = 1
    for (let k = 0; k < n; k++) {
      for (const offset of offsets) {
        const i = queue[k] + offset
        if (mask[i] !== 1) continue
        mask[i] = 2
        queue[n++] = i
      }
    }
    if (n < minArea) for (let k = 0; k < n; k++) mask[queue[k]] = 0
  }
  for (let i = 0; i < mask.length; i++) mask[i] >>= 1
}

// Guo-Hall thinning, with the two directional deletion tests tabulated for
// all 3x3 neighbourhoods. A pass cannot disconnect a stroke or erase a tip.
const passes = new Uint8Array(256)
for (let bits = 0; bits < 256; bits++) {
  const [e, se, s, sw, w, nw, n, ne] = Array.from({ length: 8 }, (_, d) => (bits >> d) & 1)
  const connected = (!n & (ne | e)) + (!e & (se | s)) + (!s & (sw | w)) + (!w & (nw | n))
  const pairs = Math.min(
    (nw | n) + (ne | e) + (se | s) + (sw | w),
    (n | ne) + (e | se) + (s | sw) + (w | nw),
  )
  if (connected !== 1 || pairs < 2 || pairs > 3) continue
  if (!(w && (s || sw || !nw))) passes[bits] |= 1
  if (!(e && (n || ne || !se))) passes[bits] |= 2
}

function thin(mask, offsets, queue) {
  // Only a neighbour of a removed pixel can change its eligibility. Use
  // one worklist per pass to avoid rescanning thick solid areas each round.
  const pending = new Uint8Array(mask.length)
  const lists = [queue, new Uint32Array(mask.length)]
  const count = [0, 0]
  const removed = new Uint32Array(mask.length)
  function schedule(i) {
    if (!mask[i]) return
    if (!(pending[i] & 1)) lists[0][count[0]++] = i
    if (!(pending[i] & 2)) lists[1][count[1]++] = i
    pending[i] = 3
  }
  for (let i = 0; i < mask.length; i++) if (mask[i]) schedule(i)
  for (let p = 0; count[0] || count[1]; p ^= 1) {
    let n = 0
    for (let k = 0; k < count[p]; k++) {
      const i = lists[p][k]
      pending[i] &= ~(1 << p)
      if (!mask[i]) continue
      let bits = 0
      for (let d = 0; d < 8; d++) bits |= mask[i + offsets[d]] << d
      if (passes[bits] & (1 << p)) removed[n++] = i
    }
    count[p] = 0
    for (let k = 0; k < n; k++) mask[removed[k]] = 0
    for (let k = 0; k < n; k++) for (const offset of offsets) schedule(removed[k] + offset)
  }
}

// Suppress burrs that leave a junction within two steps of a loose end.
// Never delete a link between junctions, a loop or an independent line.
function trimSpurs(links, offsets) {
  for (let i = 0; i < links.length; i++) {
    if (degree[links[i]] !== 1) continue
    let d = first(links[i])
    const next = i + offsets[d]
    let end = next
    if (degree[links[next]] === 2) {
      d = first(links[next] ^ (1 << (d ^ 4)))
      end += offsets[d]
    }
    if (degree[links[end]] < 3) continue
    links[end] ^= 1 << (d ^ 4)
    links[i] = 0
    if (next !== end) links[next] = 0
  }
}

export function inkLines({ data, width, height }, threshold = 160, minArea = 3) {
  const stride = width + 2
  const mask = new Uint8Array(stride * (height + 2))
  const offsets = steps(stride)
  // Composite on white first. Neither invisible RGB nor white paper should
  // become ink, even at the highest threshold.
  const cutoff = Math.max(1, 255 - threshold)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x)
      const gray = (299 * data[i] + 587 * data[i + 1] + 114 * data[i + 2]) / 1000
      if ((255 - gray) * data[i + 3] >= cutoff * 255) mask[(y + 1) * stride + x + 1] = 1
    }
  }
  const queue = new Uint32Array(mask.length)
  removeDust(mask, offsets, queue, Math.max(3, minArea))
  thin(mask, offsets, queue)
  const links = new Uint8Array(mask.length)
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    for (let d = 0; d < 4; d++) {
      const j = i + offsets[d]
      if (!mask[j]) continue
      // A diagonal shortcut around an orthogonal corner creates a false
      // triangle and two false junctions.
      if (d % 2 && (mask[i + offsets[d - 1]] || mask[i + offsets[d + 1]])) continue
      links[i] |= 1 << d
      links[j] |= 1 << (d ^ 4)
    }
  }
  trimSpurs(links, offsets)
  return traceGraph(links, stride, true)
}
