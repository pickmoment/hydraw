import assert from 'node:assert/strict'
import test from 'node:test'
import { solidMesh } from '../src/solid/mesh.js'
import { projectPoint, screenDelta } from '../src/solid/project.js'
import {
  addSolid,
  appendModel,
  attachSolids,
  createScene,
  deleteModel,
  detachSolids,
  duplicateSolids,
  groupSolids,
  listModels,
  maxItems,
  removeSolids,
  rotateInView,
  saveModel,
  selectionIds,
  snapSolids,
  transformSolids,
} from '../src/solid/scene.js'

function near(actual, expected) {
  assert.equal(actual.length, expected.length)
  for (let axis = 0; axis < actual.length; axis++) {
    assert.ok(Math.abs(actual[axis] - expected[axis]) < 1e-6, `${actual} should equal ${expected}`)
  }
}

test('selected solids rotate and resize around their shared center', () => {
  const scene = createScene()
  const left = addSolid(scene, 'box', [-50, 0, 0])
  const right = addSolid(scene, 'box', [50, 0, 0])
  const ids = [left.id, right.id]
  groupSolids(scene, ids)
  assert.deepEqual(selectionIds(scene, right.id), [right.id, left.id])

  transformSolids(scene, ids, { rotate: [0, 0, 90], scale: [2, 1, 1], move: [20, 30, 0] })
  near(left.position, [20, -70, 0])
  near(right.position, [20, 130, 0])
  near(left.rotation, [0, 0, 90])
  assert.deepEqual(right.size, [192, 80, 76])

  const copies = duplicateSolids(scene, ids)
  assert.deepEqual(selectionIds(scene, copies[0]), copies)
  assert.notEqual(scene.items[2].group, left.group)
  removeSolids(scene, ids)
  groupSolids(scene, copies, true)
  assert.deepEqual(
    scene.items.map(({ group }) => group),
    [null, null],
  )
})

test('view rotation turns positions and orientations counterclockwise without changing camera depth', () => {
  const scene = createScene()
  Object.assign(scene.view, { yaw: 53, pitch: -33, zoom: 1.4, perspective: 0.65 })
  const left = addSolid(scene, 'box', screenDelta(-70, 0, scene.view))
  const right = addSolid(scene, 'box', screenDelta(70, 0, scene.view))
  left.rotation = [21, 89.999999, -35]
  const project = (point) => projectPoint(point, scene.view)
  const points = () => [left.position, right.position, solidMesh(left).vertices[0]].map(project)
  const before = points()

  rotateInView(scene, [left.id, right.id], 90)
  for (const [i, [x, y, depth]] of before.entries()) {
    near(points()[i], [300 + (y - 250), 250 - (x - 300), depth])
  }

  rotateInView(scene, [left.id, right.id], -90)
  for (const [i, point] of before.entries()) near(points()[i], point)
})

test('mirror copies preserve an asymmetric bend in reflected world coordinates', () => {
  const scene = createScene()
  const pipe = addSolid(scene, 'pipe', [40, 20, 10])
  pipe.rotation = [25, 55, -10]
  const [id] = duplicateSolids(scene, [pipe.id], true)
  const copy = scene.items.find((item) => item.id === id)
  const vertices = solidMesh(copy).vertices
  for (const [x, y, z] of solidMesh(pipe).vertices) {
    assert.ok(vertices.some(([a, b, c]) => Math.hypot(a + x, b - y, c - z) < 1e-6))
  }
  assert.notEqual(copy.size, pipe.size)
})

test('surface snapping places a selection on a rotated target and moves it as a unit', () => {
  const scene = createScene()
  const plane = addSolid(scene, 'plane', [20, 0, 0])
  plane.rotation = [0, 0, 90]
  const sphere = addSolid(scene, 'sphere', [100, 10, 0])
  const box = addSolid(scene, 'box', [135, 35, 15])
  const ids = [sphere.id, box.id]
  assert.equal(snapSolids(scene, ids), true)
  near(sphere.position, [63, 10, 0])
  near(box.position, [98, 35, 15])
  assert.equal(snapSolids(scene, [...ids, plane.id]), false)
})

test('joint rotations pivot at the parent surface, carry descendants, and reject cycles', () => {
  const scene = createScene()
  const body = addSolid(scene, 'box', [0, 0, 0])
  const arm = addSolid(scene, 'box', [0, 100, 0])
  const hand = addSolid(scene, 'box', [0, 170, 0])
  assert.equal(attachSolids(scene, [body.id, arm.id]), true)
  assert.equal(attachSolids(scene, [arm.id, hand.id]), true)
  assert.equal(attachSolids(scene, [hand.id, body.id]), false)
  near(scene.joints[0].pivot, [0, 40, 0])

  transformSolids(scene, [arm.id], { rotate: [0, 0, 90] })
  near(arm.position, [-60, 40, 0])
  near(hand.position, [-130, 40, 0])
  near(body.position, [0, 0, 0])

  const copies = duplicateSolids(scene, [body.id])
  assert.equal(copies.length, 3)
  assert.deepEqual(scene.joints[2], { parent: copies[0], child: copies[1], pivot: [26, 40, 16] })
  assert.equal(detachSolids(scene, [hand.id]), true)
  assert.equal(detachSolids(scene, [hand.id]), false)
  removeSolids(scene, [body.id])
  assert.ok(scene.items.includes(arm))
  assert.equal(scene.joints.length, 2)
})

function localStorageStub(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const storage = Object.create({
    getItem(key) {
      return this[key] ?? null
    },
    setItem(key, value) {
      this[key] = value
    },
    removeItem(key) {
      delete this[key]
    },
  })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  return storage
}

test('personal models round-trip detached scene data, preserve append relationships, and skip damaged records', (t) => {
  const storage = localStorageStub(t)
  const scene = createScene()
  const parent = addSolid(scene, 'box', [0, 0, 0])
  const child = addSolid(scene, 'cylinder', [55, 0, 0])
  groupSolids(scene, [parent.id, child.id])
  attachSolids(scene, [parent.id, child.id])
  const saved = saveModel('  복합 <형태>  ', scene, 'structure')
  assert.equal(saved.name, '복합 <형태>')
  assert.notEqual(saved.scene, scene)
  parent.position[0] = 35

  const prefix = 'hydraw-solid-model-'
  storage.setItem(`${prefix}damaged`, '{')
  storage.setItem(
    `${prefix}unsafe`,
    JSON.stringify({ ...saved, scene: { ...scene, items: [{ ...parent, id: '" invalid' }] } }),
  )
  assert.deepEqual(listModels(), [saved])

  const destination = createScene()
  const ids = appendModel(destination, saved.scene)
  assert.equal(ids.length, 2)
  assert.ok(ids.every((id) => ![parent.id, child.id].includes(id)))
  assert.deepEqual(selectionIds(destination, ids[0]), ids)
  assert.deepEqual(destination.joints, [{ parent: ids[0], child: ids[1], pivot: [48, 0, 0] }])
  assert.equal(destination.items[0].position[0], 0)
  assert.throws(() => saveModel('  ', scene, 'volume'), /Invalid model/)
  deleteModel(saved.key)
  assert.deepEqual(listModels(), [])
  assert.notEqual(storage.getItem(`${prefix}damaged`), null)
})

test('invalid shapes and over-cap model copies leave the assembly intact', () => {
  const scene = createScene()
  assert.equal(addSolid(scene, '__proto__'), null)
  assert.equal(addSolid(scene, 'box', [0, NaN, 0]), null)
  const first = addSolid(scene, 'box')
  for (let i = 1; i < maxItems; i++) addSolid(scene, 'box')
  const before = structuredClone(scene)
  assert.equal(addSolid(scene, 'box'), null)
  assert.deepEqual(duplicateSolids(scene, [first.id]), [])
  assert.deepEqual(appendModel(scene, before), [])
  transformSolids(scene, [first.id], { scale: [0, 1, 1] })
  assert.deepEqual(scene, before)
})
