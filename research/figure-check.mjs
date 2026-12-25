// Run from the project root with node research/figure-check.mjs
import assert from 'node:assert/strict'
import paper from 'paper'
import { createRig, moveJoint, presets, projectRig, setDepth } from '../src/figure/rig.js'
import { figurePaths, figurePreview } from '../src/figure/render.js'

const norm = (v) => Math.hypot(...v)
const scale = (v, n) => v.map((x) => x * n)
const add = (a, b) => a.map((x, i) => x + b[i])
const unit = (v) => scale(v, 1 / norm(v))
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0)

// Project the previous bend direction onto the next target's perpendicular plane.
// This local experiment only covers a bent limb in front view, without shoulder lift.
for (const [key, mid, root, depth, x, y, ratio] of [
  ['leftWrist', 'leftElbow', 'leftShoulder', -40, 351.8085, 236.3165, 0.41],
  ['leftAnkle', 'leftKnee', 'leftHip', 60, 309.3533, 303.9397, 0.52],
]) {
  const rig = createRig()
  setDepth(rig, key, depth)
  const reach = (470 - 470 / rig.heads) * ratio
  const world = (p) => [(p.x - 260) / p.scale, (p.y - 300) / p.scale, p.z]
  moveJoint(rig, key, x - 1.5, y)
  const before = projectRig(rig)
  const origin = world(before[root])
  const old = add(world(before[mid]), scale(origin, -1))
  const hint = add(old, scale(rig.targets[key], -reach / 2))
  moveJoint(rig, key, x + 1.5, y)
  const after = projectRig(rig)
  const target = scale(rig.targets[key], reach)
  const axis = unit(target)
  const normal = unit(add(hint, scale(axis, -dot(axis, hint))))
  const radius = Math.sqrt(reach ** 2 - norm(target) ** 2) / 2
  const next = add(scale(target, 0.5), scale(normal, radius))
  assert.ok(Math.abs(norm(next) - reach / 2) < 1e-6)
  assert.ok(Math.abs(norm(add(target, scale(next, -1))) - reach / 2) < 1e-6)
  const [dx, dy, dz] = add(origin, next)
  const projected = { x: 260 + (dx * 850) / (850 - dz), y: 300 + (dy * 850) / (850 - dz) }
  console.log(key, {
    input: distance(before[key], after[key]),
    current: distance(before[mid], after[mid]),
    proposed: distance(before[mid], projected),
  })
}

const samples = []
for (const { id } of presets)
  for (const pitch of [-45, 0, 45])
    for (let yaw = -180; yaw < 180; yaw += 15)
      samples.push({ id, pitch, yaw, p: projectRig({ ...createRig(id), yaw, pitch }) })

const parse = (pathData) => new paper.Path({ pathData, insert: false })
const validLoop = (p, clockwise) =>
  p.closed && p.clockwise === clockwise && !p.getCrossings().length && Math.abs(p.area) > 1
const valid = (paths) =>
  paths.filter((p) => p.clockwise).length === 1 && paths.every((p) => validLoop(p, p.clockwise))

// Reconstruct the union from the same filled preview parts, excluding facial guides.
function retry(points, original) {
  const shapes = Array.from(figurePreview(points).matchAll(/<path d="([^"]+)" fill="url/g), (m) =>
    parse(m[1]),
  )
  const union = shapes.reduce((a, b) => a.unite(b, { insert: false }))
  const loops = (union.children || [union]).filter((p) => Math.abs(p.area) > 1)
  assert.equal(loops.length, original.length)
  return loops.map((p, i) => {
    const line = original[i]
    if (validLoop(line, p.clockwise)) return line
    const raw = parse(p.getPathData(null, 3))
    p.flatten(0.18)
    p.simplify(0.5)
    const reduced = parse(p.getPathData(null, 3))
    if (validLoop(reduced, raw.clockwise)) return reduced
    console.log('fallback to union', { area: raw.area })
    return raw
  })
}

for (const mode of ['preview', 'skeleton', 'volume', 'outline']) {
  const run = mode === 'preview' ? (p) => figurePreview(p) : (p) => figurePaths(p, 1, mode)
  const times = []
  let failures = 0,
    recovered = 0
  for (const { p } of samples.slice(0, 20)) run(p)
  for (const { p, ...pose } of samples) {
    const start = performance.now()
    const out = run(p)
    times.push(performance.now() - start)
    if (mode !== 'outline') continue
    const paths = out.map(parse)
    if (valid(paths)) continue
    failures++
    const fixed = retry(p, paths)
    if (valid(fixed)) recovered++
    console.log(pose, {
      crossings: paths.map((s) => s.getCrossings().length),
      areas: paths.map((s) => s.area),
      retryAreas: fixed.map((s) => s.area),
    })
  }
  times.sort((a, b) => a - b)
  const percentile = (f) => times[Math.ceil(times.length * f) - 1].toFixed(2)
  console.log(mode, { n: times.length, p50ms: percentile(0.5), p95ms: percentile(0.95) })
  if (mode === 'outline') console.log({ failures, recovered })
}

// Additional boundary cases for the adjustable torso and hand shapes.
if (process.argv.includes('--extreme')) {
  let checked = 0
  for (const { id } of presets)
    for (const yaw of [-90, 0, 90, 180])
      for (const heads of [4, 9])
        for (const build of [0.7, 1.4])
          for (const tilt of [-30, 30])
            for (const lean of [-35, 55]) {
              const rig = {
                ...createRig(id),
                yaw,
                heads,
                build,
                tilt,
                lean,
                twist: tilt > 0 ? 65 : -65,
                hipWidth: 1.3,
                shoulderWidth: 1.25,
              }
              rig.hands.leftWrist = 'palm'
              rig.hands.rightWrist = 'grip'
              const p = projectRig(rig, true)
              const paths = figurePaths(p, build, 'outline').map(parse)
              assert.ok(valid(paths), JSON.stringify(rig))
              for (const key of Object.keys(rig.targets)) {
                const copy = structuredClone(rig)
                moveJoint(copy, key, p[key].x, p[key].y)
                assert.ok(distance(p[key], projectRig(copy)[key]) < 1e-5)
              }
              checked++
            }
  console.log('extreme cases passed', checked)
}
