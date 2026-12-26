import test from 'node:test'
import assert from 'node:assert/strict'
import { addSolid, createScene, types, appendModel, saveModel } from '../src/solid/scene.js'
import { mergeClay, sampleClay } from '../src/solid/clay.js'
import { renderSolid, projectPoint } from '../src/solid/render.js'
import { pickClay, startStroke, mirrorCursor, penStrength } from '../src/solid/sculpt.js'
import { refineClay } from '../src/solid/refine.js'
import { poseClay } from '../src/solid/pose.js'
import { addMannequin, figureChoices } from '../src/solid/figure.js'

test('all rotated molds and a posed mannequin produce closed, finite clay surfaces', () => {
  for (const type of [...Object.keys(types), 'mannequin']) {
    const scene = createScene()
    if (type === 'mannequin') addMannequin(scene, figureChoices()[0].rig)
    else {
      const item = addSolid(scene, type)
      item.rotation = [32, -10, 15]
      item.taper = 0.36
    }
    const before = structuredClone(scene)
    const { vertices, faces } = mergeClay(scene.items)
    assert.deepEqual(scene, before)
    assert.ok(vertices.length > 20 && vertices.every((p) => p.every(Number.isFinite)), type)
    const edges = new Set()
    for (const f of faces) {
      for (let i = 0; i < 3; i++) {
        const a = f[i],
          b = f[(i + 1) % 3]
        assert.ok(a !== b && vertices[a] && vertices[b], type)
        if (!edges.delete(b * 65536 + a)) edges.add(a * 65536 + b)
      }
    }
    assert.equal(edges.size, 0, type)
  }
})

test('one interior sample produces eight ordered corners that relax symmetrically', () => {
  const scene = createScene()
  const center = [2, 3, 4]
  addSolid(scene, 'sphere', center).size = [3, 3, 3]
  const grid = { step: 2, origin: center }
  for (const blend of [0, 0.5]) {
    const { vertices, faces } = sampleClay(scene.items, blend, [], undefined, grid)
    assert.equal(vertices.length, 8)
    assert.equal(faces.length, 12)
    // Each corner starts half a unit from the center on each axis. One of
    // its three neighbors flips that axis, so each pass scales it by 2/3.
    const radius = 0.5 * (2 / 3) ** (blend ? 3 : 1)
    vertices.forEach((p, i) => {
      for (let k = 0; k < 3; k++) {
        const expected = center[k] + (i & (1 << k) ? radius : -radius)
        assert.ok(Math.abs(p[k] - expected) < 1e-12)
      }
    })
  }
})

test('blending fills the crease between overlapping shapes, keeping one editable outline', () => {
  const scene = createScene()
  scene.view = { ...scene.view, yaw: 0, pitch: 0, perspective: 0 }
  addSolid(scene, 'sphere', [-36, 0, 0])
  addSolid(scene, 'sphere', [36, 0, 0])
  const depths = [0, 1].map((blend) => {
    scene.sculpt = mergeClay(scene.items, blend)
    const { clay, paths } = renderSolid(scene, 'outline')
    assert.equal(paths.length, 1)
    assert.match(paths[0], /Z$/)
    return pickClay(clay, scene.view, 300, 250).depth
  })
  assert.ok(depths[1] > depths[0] + 1)
})

test('front surface picking follows perspective and each brush changes only the local region', () => {
  const scene = createScene()
  addSolid(scene, 'sphere')
  scene.sculpt = mergeClay(scene.items)
  const { clay, paths } = renderSolid(scene, 'lines')
  assert.equal(paths.length, 1)
  assert.match(paths[0], /Z$/)
  const { seed, point, depth } = pickClay(clay, scene.view, 305, 253)
  const screen = projectPoint(point, scene.view)
  for (const [i, n] of [305, 253, depth].entries()) assert.ok(Math.abs(screen[i] - n) < 1e-6)
  assert.equal(pickClay(clay, scene.view, 0, 0), undefined)
  const original = structuredClone(scene.sculpt)
  const options = { radius: 22, strength: 0.75, falloff: 0.8 }
  for (const brush of ['pull', 'inflate', 'press', 'smooth']) {
    const stroke = startStroke(clay, scene.view, 305, 253, { ...options, brush })
    const result = stroke(brush === 'pull' ? 315 : 305, 253)
    assert.equal(result.faces, scene.sculpt.faces)
    assert.ok(
      result.vertices.filter((p, i) => p !== scene.sculpt.vertices[i]).length <
        result.vertices.length / 3,
    )
    const a = projectPoint(scene.sculpt.vertices[seed], scene.view)
    const b = projectPoint(result.vertices[seed], scene.view)
    if (brush === 'pull') assert.ok(b[0] > a[0] + 6)
    if (brush === 'inflate') assert.ok(b[2] > a[2] + 1)
    if (brush === 'press') assert.ok(b[2] < a[2] - 1)
    if (brush === 'smooth') assert.notDeepEqual(a, b)
    assert.deepEqual(scene.sculpt, original)
  }
})

test('sculpting never crosses to a disconnected shape and invalid meshes cannot be saved', () => {
  const scene = createScene()
  scene.view.yaw = scene.view.pitch = scene.view.perspective = 0
  addSolid(scene, 'sphere', [-49, 0, 0])
  addSolid(scene, 'sphere', [49, 0, 0])
  scene.sculpt = mergeClay(scene.items, 0)
  const { clay } = renderSolid(scene, 'outline')
  const stroke = startStroke(clay, scene.view, 280, 250, {
    brush: 'press',
    radius: 100,
    strength: 0.5,
    falloff: 1,
  })
  const { vertices } = stroke(280, 250)
  assert.ok(vertices.some((p, i) => p !== scene.sculpt.vertices[i]))
  assert.ok(vertices.every((p, i) => p[0] < 0 || p === scene.sculpt.vertices[i]))
  assert.deepEqual(appendModel(createScene(), scene), [])
  const broken = structuredClone(scene)
  broken.sculpt.faces[0][0] = vertices.length
  assert.throws(() => saveModel('test', broken, 'volume'), /Invalid model/)
  broken.sculpt = structuredClone(scene.sculpt)
  broken.sculpt.vertices[1][2] = Infinity
  assert.throws(() => saveModel('test', broken, 'volume'), /Invalid model/)
})

const settings = { brush: 'inflate', strength: 1, falloff: 0.8, radius: 14 }
function roundClay() {
  const scene = createScene()
  Object.assign(scene.view, { yaw: 0, pitch: 0, perspective: 0 })
  addSolid(scene, 'sphere', [55, 0, 0])
  scene.sculpt = mergeClay(scene.items)
  return scene
}
test('symmetry follows a translated, rotated model and overlapping dabs have one dose', () => {
  const scene = roundClay()
  const single = renderSolid(scene, 'lines').clay
  scene.sculpt.symmetry = true
  const twin = renderSolid(scene, 'lines').clay
  const mirror = mirrorCursor(twin, scene.view, 330, 250, 14)
  assert.ok(Math.abs(mirror.x - 380) < 1e-5)
  const pulled = startStroke(twin, scene.view, 330, 250, { ...settings, brush: 'pull' })(322, 250)
  const [left, right] = [330, 380].map((x) => pickClay(twin, scene.view, x, 250).seed)
  assert.ok(pulled.vertices[left][0] < scene.sculpt.vertices[left][0] - 7)
  assert.ok(pulled.vertices[right][0] > scene.sculpt.vertices[right][0] + 7)
  const center = pickClay(twin, scene.view, 355, 250).seed
  const dab = (body) => startStroke(body, scene.view, 355, 250, settings)(355, 250).vertices[center]
  scene.sculpt.symmetry = false
  const once = dab(single)
  scene.sculpt.symmetry = true
  assert.deepEqual(dab(twin), once)
  scene.view.yaw = 90
  const side = renderSolid(scene, 'lines').clay
  const mask = startStroke(side, scene.view, 300, 250, { ...settings, brush: 'protect' })(300, 250).mask
  const protectedX = scene.sculpt.vertices.filter((_, i) => mask[i]).map((p) => p[0])
  assert.ok(Math.min(...protectedX) < 14 && Math.max(...protectedX) > 96)
})

test('pen pressure scales contact and interpolates swipes without changing mouse and touch strength', () => {
  const scene = roundClay()
  const { clay } = renderSolid(scene, 'lines')
  const pen = { pointerType: 'pen', pressure: 0.25 }
  const force = penStrength(pen, true)
  for (const pointerType of ['mouse', 'touch'])
    assert.equal(penStrength({ ...pen, pointerType }, true), 1)
  assert.equal(penStrength(pen, false), 1)
  assert.equal(penStrength({ ...pen, pressure: 0 }, true), undefined)
  const { seed } = pickClay(clay, scene.view, 355, 250)
  const displacement = (f) =>
    startStroke(clay, scene.view, 355, 250, settings, f)(355, 250).vertices[seed][2] -
    scene.sculpt.vertices[seed][2]
  assert.ok(Math.abs(displacement(force) / displacement(1) - force) < 1e-6)
  const stroke = () => startStroke(clay, scene.view, 335, 250, settings, 0.25)
  const a = stroke(),
    b = stroke()
  a(355, 250, 0.625)
  const slow = a(375, 250, 1)
  const fast = b(375, 250, 1)
  assert.ok(fast.vertices.every((p, i) => Math.abs(p[2] - slow.vertices[i][2]) < 1e-7))
})

test('protection is edit-only and adaptive edge splitting preserves topology and protected points', () => {
  const scene = roundClay()
  const { clay, paths } = renderSolid(scene, 'lines')
  scene.sculpt = startStroke(clay, scene.view, 330, 250, { ...settings, brush: 'protect' })(330, 250)
  const marked = renderSolid(scene, 'lines', [], true)
  assert.deepEqual(marked.paths, paths)
  assert.match(marked.svg, /data-solid-protected/)
  assert.doesNotMatch(renderSolid(scene, 'lines').svg, /data-solid-protected/)
  for (const brush of ['inflate', 'pull', 'press', 'smooth']) {
    const stroke = startStroke(marked.clay, scene.view, 330, 250, { ...settings, brush, radius: 8 })
    assert.equal(stroke(332, 250), scene.sculpt)
  }
  const pulled = startStroke(marked.clay, scene.view, 380, 250, { ...settings, brush: 'pull' })(416, 250)
  const refined = refineClay(pulled)
  assert.ok(refined.vertices.length > pulled.vertices.length)
  assert.equal(refined.mask.length, refined.vertices.length)
  assert.ok(pulled.vertices.every((p, i) => !pulled.mask[i] || refined.vertices[i] === p))
  assert.ok(refined.vertices.every((p) => p.every(Number.isFinite)))
  const edges = new Map()
  for (const face of refined.faces)
    for (let i = 0; i < 3; i++) {
      const a = face[i],
        b = face[(i + 1) % 3]
      const key = Math.min(a, b) * 65536 + Math.max(a, b)
      edges.set(key, (edges.get(key) ?? 0) + 1)
    }
  assert.ok([...edges.values()].every((n) => n === 2))
})

test('subtraction leaves a through hole and rejects an empty result or missed cutter', () => {
  const scene = createScene()
  Object.assign(scene.view, { yaw: 0, pitch: 0, perspective: 0 })
  const base = addSolid(scene, 'box')
  const cutter = addSolid(scene, 'cylinder', [0, 0, 0])
  cutter.size = [40, 180, 40]
  cutter.rotation = [90, 0, 0]
  scene.sculpt = mergeClay(scene.items, 0, [cutter.id])
  const { clay, paths } = renderSolid(scene, 'outline')
  assert.equal(pickClay(clay, scene.view, 300, 250), undefined)
  assert.equal(paths.length, 2)
  assert.ok(paths.every((p) => p.endsWith('Z')))
  assert.throws(() => mergeClay(scene.items, 0, [base.id, cutter.id]), /몸체/)
  cutter.position[0] = 400
  assert.throws(() => mergeClay(scene.items, 0, [cutter.id]), /겹치도록/)
  cutter.position[0] = 0
  cutter.size = [300, 300, 300]
  assert.throws(() => mergeClay(scene.items, 0, [cutter.id]), /남은/)
})

test('posing rotates the child chain about its pivot while preserving rest and mask data', () => {
  const scene = createScene()
  addMannequin(scene, figureChoices()[0].rig)
  scene.sculpt = mergeClay(scene.items)
  Object.assign(scene.view, { yaw: 0, pitch: 0, perspective: 0 })
  const base = renderSolid(scene, 'lines').clay
  const depth = (body) => pickClay(body, scene.view, 300, 250).depth
  scene.sculpt = startStroke(base, scene.view, 300, 250, { ...settings, radius: 22 })(300, 250)
  const modeled = renderSolid(scene, 'lines').clay
  assert.ok(depth(modeled) > depth(base) + 1)
  scene.sculpt = startStroke(modeled, scene.view, 300, 250, { ...settings, brush: 'protect' })(300, 250)
  const rest = structuredClone(scene)
  const pose = scene.joints.map(() => [0, 0, 0])
  pose[3][2] = 45
  scene.sculpt = { ...scene.sculpt, posing: true, pose }
  const posed = poseClay(scene)
  const raised = renderSolid(scene, 'lines').clay
  assert.equal(pickClay(raised, scene.view, 360, 185), undefined)
  assert.ok(pickClay(raised, scene.view, 398, 185))
  assert.ok(Math.abs(depth(raised) - depth(modeled)) < 1e-4)
  assert.deepEqual(scene.sculpt.mask, rest.sculpt.mask)
  assert.deepEqual(posed.pivots[3], scene.joints[3].pivot)
  assert.notDeepEqual(posed.pivots[4], scene.joints[4].pivot)
  assert.deepEqual(posed.pivots[10], scene.joints[10].pivot)
  assert.ok(posed.vertices.some((v, i) => v !== scene.sculpt.vertices[i]))
  assert.deepEqual(scene.sculpt.vertices, rest.sculpt.vertices)
  assert.deepEqual(scene.items, rest.items)
  for (const invalid of [
    { mask: [1] },
    { axisX: NaN },
    { symmetry: 'false' },
    { pose: [] },
    { cutters: ['missing'] },
    { splits: [1e9] },
  ]) {
    assert.throws(
      () => saveModel('test', { ...scene, sculpt: { ...scene.sculpt, ...invalid } }, 'volume'),
      /Invalid model/,
    )
  }
})
