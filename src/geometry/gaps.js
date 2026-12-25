import { length, pos } from './common.js'
import { targets, nearest } from './divider-snap.js'
import { dividerEdges } from './dividers.js'
import { flood, regionPath } from './fill.js'

// Document pixels, independent of the viewport zoom and the artwork gap slider.
export const gapRadius = 8
const maxTrials = 8

function* bridges(dividers, seed) {
  const paths = targets(dividers)
  const ends = []
  for (const [index, path] of paths.entries()) {
    if (path.closed || path.segments.length < 2) continue
    for (const side of [0, -1]) {
      const { x, y } = path.segments.at(side).point
      ends.push({ x, y, index, side, distance: length({ x, y }, seed) })
    }
  }
  // Use the same corner preference as endpoint snapping. A pair of loose
  // ends may find each other from both directions, so test it only once.
  const seen = new Set()
  for (const { x, y, index, side } of ends.sort((l, r) => l.distance - r.distance)) {
    const a = { x, y }
    const b = nearest(paths, a, gapRadius + 1e-6, index, side)
    if (!b || length(a, b) < 0.001) continue
    const key = [pos(a), pos(b)].sort().join('L')
    if (seen.has(key)) continue
    seen.add(key)
    yield { bridge: 'M' + key, a, b, distance: length(a, b) }
  }
}

export function checkGaps({ width, height }, dividers, p) {
  if (!(p.x >= 0 && p.y >= 0 && p.x < width && p.y < height)) return
  const seed = Math.floor(p.y) * width + Math.floor(p.x)
  const edges = dividerEdges(dividers, width, height, 0)
  const measure = (cuts) => flood(null, width, height, seed, cuts)
  const before = measure(edges)
  const d = before && regionPath(before.region, width, height, 0, before)
  const gaps = []
  const candidates = []
  let scratch
  function trial(list) {
    scratch ??= new Uint8Array(edges.length)
    scratch.set(edges)
    dividerEdges(
      list.map((c) => c.bridge),
      width,
      height,
      0,
      scratch,
    )
    const after = measure(scratch)
    return after && after.size !== before?.size ? after : null
  }
  let trials = 0
  for (const candidate of bridges(dividers, p)) {
    if (++trials > maxTrials) break
    candidates.push(candidate)
    const after = trial([candidate])
    // A new edge can only remove pixels from a closed component. Equal counts
    // mean identical regions. An open component must become paintable.
    if (!after) continue
    const path = regionPath(after.region, width, height, 0, after)
    if (path && path !== d) gaps.push({ ...candidate, d: path, size: after.size })
  }
  const result = { d, size: before?.size, gaps, limited: trials > maxTrials }
  // Keep independent choices separate. Only offer an explicit group when
  // closing a single gap can't help. Remove every unnecessary bridge first.
  if (!gaps.length && candidates.length > 1) {
    let after = trial(candidates)
    if (after) {
      for (let i = candidates.length - 1; i >= 0 && candidates.length > 2; i--) {
        const smaller = trial(candidates.toSpliced(i, 1))
        if (!smaller) continue
        after = smaller
        candidates.splice(i, 1)
      }
      const path = regionPath(after.region, width, height, 0, after)
      if (path && path !== d) result.group = { bridges: candidates, size: after.size, d: path }
    }
  }
  return result
}
