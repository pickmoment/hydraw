import { maxSide } from '../shared/dimensions.js'

// Keep progress bounded for opacity and other properties with hard limits.
export const presets = {
  linear: ['직선 · 일정한 속도', (t) => t],
  in: ['천천히 시작', (t) => t * t],
  out: ['천천히 끝', (t) => t * (2 - t)],
  smooth: ['부드럽게', (t) => t * t * (3 - 2 * t)],
  accelerate: ['끝에서 빠르게 가속', (t) => t ** 3],
  decelerate: ['빠르게 출발 후 감속', (t) => 1 - (1 - t) ** 3],
  hold: ['유지 · 장면 전환', () => 0],
}
// Flat [time, progress, ...] pairs exclude the two fixed endpoints.
export const maxPoints = 16

function validPoints(points, ordered) {
  if (!Array.isArray(points) || !points.length || points.length % 2 || points.length > 2 * maxPoints)
    return false
  for (let i = 0; i < points.length; i++) {
    const n = points[i]
    if (!Number.isFinite(n) || n < 0 || n > 1) return false
    if (ordered && i % 2 === 0 && i > 0 && n < points[i - 2]) return false
  }
  return true
}
export function validEase(value) {
  if (value?.type === 'segments') return validPoints(value.points, true)
  if (typeof value === 'string') return Object.hasOwn(presets, value)
  // CSS cubic curves allow crossed handles. Higher degrees need ordered times
  // so that every time still maps to a single progress value.
  return validPoints(value, value?.length > 4)
}

export function validNodeEase(value) {
  if (value?.type === 'step') return Number.isFinite(value.at) && value.at > 0 && value.at <= 1
  if (value?.type !== 'jump') return validEase(value)
  return Number.isFinite(value.height) && value.height > 0 && value.height <= maxSide
}

export function jumpLift(time) {
  return 4 * time * (1 - time)
}

// Compare the same normalized frame time as progress() at exact boundaries.
export function stepFrame(from, to, at) {
  const length = to - from
  const frame = Math.floor(length * at)
  return from + frame + Number(frame / length < at)
}

export function bezierCoordinate(points, axis, t, work = []) {
  const s = 1 - t
  if (points.length === 4) return 3 * s * t * (s * points[axis] + t * points[axis + 2]) + t ** 3
  // De Casteljau's algorithm also works for a single quadratic handle.
  const degree = points.length / 2 + 1
  work[0] = 0
  for (let i = 1; i < degree; i++) work[i] = points[2 * (i - 1) + axis]
  work[degree] = 1
  for (let n = degree; n > 0; n--) for (let i = 0; i < n; i++) work[i] = s * work[i] + t * work[i + 1]
  return work[0]
}

export function progress(ease, time) {
  if (ease.type === 'step') return time >= ease.at ? 1 : 0
  if (ease.type === 'jump') return time
  if (ease.type === 'segments') {
    if (time === 0 || time === 1) return time
    const p = ease.points
    let i = 0
    // The last point at a shared time wins, preserving instantaneous steps.
    while (i < p.length && p[i] <= time) i += 2
    const x = p[i - 2] ?? 0,
      y = p[i - 1] ?? 0
    return y + ((time - x) / ((p[i] ?? 1) - x)) * ((p[i + 1] ?? 1) - y)
  }
  if (!Array.isArray(ease)) return presets[ease][1](time)
  if (time === 0 || time === 1) return time
  const work = []
  // Solve the time axis first. Sampling y(time) directly ignores the X coordinates.
  let lo = 0,
    hi = 1
  for (let i = 0; i < 24; i++) {
    const t = (lo + hi) / 2
    const x = bezierCoordinate(ease, 0, t, work)
    if (x === time) return bezierCoordinate(ease, 1, t, work)
    if (x < time) lo = t
    else hi = t
  }
  return bezierCoordinate(ease, 1, (lo + hi) / 2, work)
}
