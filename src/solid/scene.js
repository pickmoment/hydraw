import { rotation as makeRotation, solidMesh } from './mesh.js'
import { screenDelta } from './project.js'
import { clayCenterX, maxClayVertices } from './clay.js'

export const types = Object.freeze({
  sphere: '구',
  box: '직육면체',
  cylinder: '원기둥',
  cone: '원뿔',
  capsule: '캡슐',
  torus: '토러스',
  plane: '평면',
  pipe: '굽은 파이프',
})

export const limits = {
  position: [-2400, 2400],
  size: [2, 800],
  rotation: [-180, 180],
  taper: [0, 1],
  thickness: [0.1, 0.9],
  yaw: [-180, 180],
  pitch: [-90, 90],
  zoom: [0.35, 2.5],
  perspective: [0, 1],
  light: [0, 360],
}

const sizes = {
  sphere: [86, 86, 86],
  box: [96, 80, 76],
  cylinder: [65, 108, 65],
  cone: [76, 108, 76],
  capsule: [56, 118, 56],
  torus: [100, 26, 100],
  plane: [148, 2, 110],
  pipe: [100, 100, 36],
}
export const maxItems = 100
const jointRange = [-3200, 3200]
const storagePrefix = 'hydraw-solid-model-'
const modes = ['volume', 'structure', 'xray', 'outline', 'lines', 'light']
const idPattern = /^[a-z\d][a-z\d_-]{0,79}$/i
const radians = Math.PI / 180
const zero = [0, 0, 0]
const ones = [1, 1, 1]
const add = (a, b) => a.map((n, axis) => n + b[axis])
const subtract = (a, b) => a.map((n, axis) => n - b[axis])
const product = (a, b) => a.map((n, axis) => n * b[axis])
const multiply = (v, factor) => v.map((n) => n * factor)
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = ([ax, ay, az], [bx, by, bz]) => [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]
const distanceSquared = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
const bounded = (n, [min, max]) => Math.min(max, Math.max(min, n))

let sequence = 0
function newId() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${++sequence}-${Math.random().toString(36).slice(2)}`
  )
}

function vector(value) {
  return Array.isArray(value) && value.length === 3 && [0, 1, 2].every((i) => Number.isFinite(value[i]))
}

function transpose([x, y, z]) {
  return [0, 1, 2].map((axis) => [x[axis], y[axis], z[axis]])
}

function rotationMatrix(rotation) {
  const basis = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
  return transpose(basis.map(makeRotation(rotation)))
}

function rotatePoint(point, matrix) {
  return matrix.map((row) => dot(row, point))
}

function composeRotations(a, b) {
  const columns = transpose(b)
  return a.map((row) => columns.map((column) => dot(row, column)))
}

function eulerAngles(matrix) {
  const cosine = Math.hypot(matrix[0][0], matrix[1][0])
  const y = Math.atan2(-matrix[2][0], cosine)
  if (cosine < 1e-10) return [Math.atan2(-matrix[1][2], matrix[1][1]) / radians, y / radians, 0]
  return [
    Math.atan2(matrix[2][1], matrix[2][2]) / radians,
    y / radians,
    Math.atan2(matrix[1][0], matrix[0][0]) / radians,
  ]
}

function safePosition(value, range = limits.position) {
  return value.map((n) => bounded(n, range))
}

export function createScene() {
  return { items: [], joints: [], view: { yaw: -26, pitch: 20, zoom: 1, perspective: 0.35, light: 315 } }
}

export function addSolid(scene, type, position) {
  if (
    typeof type !== 'string' ||
    !Object.hasOwn(types, type) ||
    scene.items.length >= maxItems ||
    (position !== undefined && !vector(position))
  )
    return null
  const offset = (scene.items.length % 7) * 22
  const item = {
    id: newId(),
    type,
    position: safePosition(position ?? [offset, 0, offset / 2]),
    size: [...sizes[type]],
    rotation: [0, 0, 0],
    taper: 0,
    thickness: 0.38,
    group: null,
  }
  scene.items.push(item)
  return item
}

function selectedItems(scene, ids) {
  const selected = new Set(ids)
  return scene.items.filter((item) => selected.has(item.id))
}

export function withDescendants(scene, ids) {
  const selected = new Set(ids)
  const childrenByParent = new Map()
  for (const joint of scene.joints ?? []) {
    if (!childrenByParent.has(joint.parent)) childrenByParent.set(joint.parent, [])
    childrenByParent.get(joint.parent).push(joint.child)
  }
  for (const id of selected) {
    for (const child of childrenByParent.get(id) ?? []) selected.add(child)
  }
  return selected
}

export function selectionIds(scene, id) {
  const item = scene.items.find((solid) => solid.id === id)
  if (!item) return []
  if (!item.group) return [id]
  return [
    id,
    ...scene.items
      .filter((solid) => solid.id !== id && solid.group === item.group)
      .map((solid) => solid.id),
  ]
}

export function duplicateSolids(scene, ids, mirror = false) {
  const copies = selectedItems(scene, withDescendants(scene, ids))
  return insertCopies(scene, copies, scene.joints ?? [], mirror, [26, 0, 16])
}

export function appendModel(scene, modelScene) {
  if (scene.sculpt || modelScene?.sculpt) return []
  const snapshot = sceneSnapshot(modelScene)
  if (!snapshot) return []
  return insertCopies(
    scene,
    snapshot.items,
    snapshot.joints,
    false,
    scene.items.length ? [26, 0, 16] : zero,
  )
}

function insertCopies(scene, copies, sourceJoints, mirror, offset) {
  if (scene.items.length + copies.length > maxItems) return []
  const copyIds = new Map(copies.map(({ id }) => [id, newId()]))
  const groups = new Map()
  const place = (point, range) =>
    safePosition(mirror ? [-point[0], point[1], point[2]] : add(point, offset), range)

  for (const item of copies) {
    if (item.group && !groups.has(item.group)) groups.set(item.group, newId())
    let rotation = [...item.rotation]
    if (mirror) {
      if (item.type === 'pipe') {
        // The bend is symmetric about its local XY plane.
        const reflected = rotationMatrix(rotation).map((row, i) =>
          row.map((n, j) => n * (i === 0 ? -1 : 1) * (j === 2 ? -1 : 1)),
        )
        rotation = eulerAngles(reflected)
      } else {
        rotation = [rotation[0], -rotation[1], -rotation[2]]
      }
    }
    scene.items.push({
      ...item,
      id: copyIds.get(item.id),
      position: place(item.position),
      size: [...item.size],
      rotation,
      group: groups.get(item.group) ?? null,
    })
  }

  const joints = sourceJoints
    .filter(({ parent, child }) => copyIds.has(parent) && copyIds.has(child))
    .map(({ parent, child, pivot }) => ({
      parent: copyIds.get(parent),
      child: copyIds.get(child),
      pivot: place(pivot, jointRange),
    }))
  scene.joints = [...(scene.joints ?? []), ...joints]
  return [...copyIds.values()]
}

export function groupSolids(scene, ids, ungroup = false) {
  const items = selectedItems(scene, ids)
  if (items.length < 2 && !ungroup) return false
  const group = ungroup ? null : newId()
  for (const item of items) item.group = group
  return items.length > 0
}

export function removeSolids(scene, ids) {
  const selected = new Set(ids)
  scene.items = scene.items.filter(({ id }) => !selected.has(id))
  scene.joints = (scene.joints ?? []).filter(
    ({ parent, child }) => !selected.has(parent) && !selected.has(child),
  )
}

export function transformSolids(scene, ids, { move = zero, rotate = zero, scale = ones } = {}) {
  if (
    ![move, rotate, scale].every(vector) ||
    scale.some((n) => n <= 0 || n > limits.size[1] / limits.size[0])
  )
    return
  const matrix = rotate.some((angle) => angle !== 0) ? rotationMatrix(rotate) : null
  applyTransform(scene, ids, matrix, move, scale)
}

export function rotateInView(scene, ids, angleDegrees) {
  if (!Number.isFinite(angleDegrees) || angleDegrees % 360 === 0) return
  const unit = (direction) => multiply(direction, 1 / Math.hypot(...direction))
  const right = unit(screenDelta(1, 0, scene.view))
  const up = unit(screenDelta(0, -1, scene.view))
  const cameraFromWorld = [right, up, cross(right, up)]
  const cameraRotation = rotationMatrix([0, 0, angleDegrees % 360])
  const worldRotation = composeRotations(
    transpose(cameraFromWorld),
    composeRotations(cameraRotation, cameraFromWorld),
  )
  applyTransform(scene, ids, worldRotation, zero, ones)
}

function applyTransform(scene, ids, matrix, move, scale) {
  const selection = selectedItems(scene, ids)
  if (!selection.length) return
  const moving = withDescendants(
    scene,
    selection.map(({ id }) => id),
  )
  const hinge =
    selection.length === 1 && matrix && scene.joints?.find(({ child }) => child === selection[0].id)
  const center = hinge
    ? hinge.pivot
    : multiply(
        selection.reduce((sum, { position }) => add(sum, position), zero),
        1 / selection.length,
      )
  const transformPoint = (point, range) => {
    const offset = product(subtract(point, center), scale)
    return safePosition(add(add(center, matrix ? rotatePoint(offset, matrix) : offset), move), range)
  }

  for (const item of scene.items) {
    if (!moving.has(item.id)) continue
    item.position = transformPoint(item.position)
    item.size = product(item.size, scale).map((n) => bounded(n, limits.size))
    if (matrix) item.rotation = eulerAngles(composeRotations(matrix, rotationMatrix(item.rotation)))
  }
  for (const joint of scene.joints ?? []) {
    if (moving.has(joint.child)) joint.pivot = transformPoint(joint.pivot, jointRange)
  }
}

function nearestOnTriangle(p, a, b, c) {
  const ab = subtract(b, a)
  const ac = subtract(c, a)
  const ap = subtract(p, a)
  const d1 = dot(ab, ap)
  const d2 = dot(ac, ap)
  if (d1 <= 0 && d2 <= 0) return a

  const bp = subtract(p, b)
  const d3 = dot(ab, bp)
  const d4 = dot(ac, bp)
  if (d3 >= 0 && d4 <= d3) return b
  const vc = d1 * d4 - d3 * d2
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, multiply(ab, d1 / (d1 - d3)))

  const cp = subtract(p, c)
  const d5 = dot(ab, cp)
  const d6 = dot(ac, cp)
  if (d6 >= 0 && d5 <= d6) return c
  const vb = d5 * d2 - d1 * d6
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, multiply(ac, d2 / (d2 - d6)))

  const va = d3 * d6 - d5 * d4
  if (va <= 0 && d4 >= d3 && d5 >= d6)
    return add(b, multiply(subtract(c, b), (d4 - d3) / (d4 - d3 + d5 - d6)))
  return add(a, add(multiply(ab, vb / (va + vb + vc)), multiply(ac, vc / (va + vb + vc))))
}

function nearestSurface(point, mesh, doubleSided = false) {
  let nearest = null
  let shortest = Infinity
  for (const [i, j, k] of mesh.faces) {
    const a = mesh.vertices[i],
      b = mesh.vertices[j],
      c = mesh.vertices[k]
    const normal = cross(subtract(b, a), subtract(c, a))
    const length = Math.hypot(...normal)
    if (length < 1e-8) continue
    const contact = nearestOnTriangle(point, a, b, c)
    const distance = distanceSquared(contact, point)
    if (distance >= shortest) continue
    const direction = subtract(point, contact)
    const outside = dot(normal, direction) > 0
    const contactNormal =
      distance > 1e-14 && (outside || doubleSided)
        ? multiply(direction, 1 / Math.sqrt(distance))
        : multiply(normal, 1 / length)
    nearest = { point: contact, normal: contactNormal, distance }
    shortest = distance
  }
  return nearest
}

function supportPoint(mesh, direction, reference) {
  const heights = mesh.vertices.map((vertex) => dot(vertex, direction))
  const extreme = Math.max(...heights)
  let nearest = null
  let shortest = Infinity
  for (const face of mesh.faces) {
    const points = face
      .filter((index) => extreme - heights[index] < 1e-7)
      .map((index) => mesh.vertices[index])
    if (!points.length) continue
    const [a, b, c] = points
    let contact = a
    if (c && Math.hypot(...cross(subtract(b, a), subtract(c, a))) > 1e-8) {
      contact = nearestOnTriangle(reference, a, b, c)
    } else if (b) {
      const edge = subtract(b, a)
      const length = dot(edge, edge)
      if (length > 1e-8)
        contact = add(a, multiply(edge, bounded(dot(subtract(reference, a), edge) / length, [0, 1])))
    }
    const distance = distanceSquared(contact, reference)
    if (distance >= shortest) continue
    nearest = contact
    shortest = distance
  }
  return nearest
}

function meshBounds({ vertices }) {
  const lower = [Infinity, Infinity, Infinity]
  const upper = [-Infinity, -Infinity, -Infinity]
  for (const vertex of vertices) {
    for (let axis = 0; axis < 3; axis++) {
      lower[axis] = Math.min(lower[axis], vertex[axis])
      upper[axis] = Math.max(upper[axis], vertex[axis])
    }
  }
  return { lower, upper }
}

export function snapSolids(scene, ids) {
  const moving = withDescendants(scene, ids)
  const sources = selectedItems(scene, moving)
  const targets = scene.items.filter(({ id }) => !moving.has(id))
  if (!sources.length || !targets.length) return false

  let closest = null
  for (const target of targets) {
    const mesh = solidMesh(target)
    const { lower, upper } = meshBounds(mesh)
    for (const source of sources) {
      const lowerBound = source.position.map((n, axis) => bounded(n, [lower[axis], upper[axis]]))
      if (closest && distanceSquared(source.position, lowerBound) >= closest.distance) continue
      const surface = nearestSurface(source.position, mesh, target.type === 'plane')
      if (surface && (!closest || surface.distance < closest.distance)) closest = { ...surface, source }
    }
  }
  if (!closest) return false

  const source = supportPoint(
    solidMesh(closest.source),
    multiply(closest.normal, -1),
    closest.source.position,
  )
  if (!source) return false
  transformSolids(scene, ids, { move: subtract(closest.point, source) })
  return true
}

export function attachSolids(scene, ids) {
  const existing = new Map(scene.items.map((item) => [item.id, item]))
  const [parent, ...children] = [...new Set(ids)].filter((id) => existing.has(id))
  if (!children.length || children.some((child) => withDescendants(scene, [child]).has(parent)))
    return false

  const parentItem = existing.get(parent)
  const mesh = solidMesh(parentItem)
  const replaced = new Set(children)
  const joints = (scene.joints ?? []).filter(({ child }) => !replaced.has(child))
  for (const child of children) {
    const { position } = existing.get(child)
    const contact = nearestSurface(position, mesh, parentItem.type === 'plane')
    joints.push({ parent, child, pivot: contact?.point ?? [...position] })
  }
  scene.joints = joints
  return true
}

export function detachSolids(scene, ids) {
  const joints = scene.joints ?? []
  const selected = new Set(ids)
  scene.joints = joints.filter(({ child }) => !selected.has(child))
  return joints.length !== scene.joints.length
}

function validId(id) {
  return typeof id === 'string' && idPattern.test(id)
}

function validValue(value, range) {
  return Number.isFinite(value) && value >= range[0] && value <= range[1]
}

function validVector(value, range) {
  return vector(value) && value.every((n) => validValue(n, range))
}

function sceneSnapshot(scene) {
  const { items, joints = [], view } = scene ?? {}
  if (
    !Array.isArray(items) ||
    items.length > maxItems ||
    !Array.isArray(joints) ||
    joints.length > maxItems ||
    !view
  )
    return null

  const ids = new Set()
  const snapshot = { items: [], joints: [], view: {} }
  for (const item of items) {
    if (!item) return null
    const { id, type, position, size, rotation, taper, thickness, group } = item
    if (
      !validId(id) ||
      ids.has(id) ||
      typeof type !== 'string' ||
      !Object.hasOwn(types, type) ||
      !validVector(position, limits.position) ||
      !validVector(size, limits.size) ||
      !validVector(rotation, limits.rotation) ||
      !validValue(taper, limits.taper) ||
      !validValue(thickness, limits.thickness) ||
      (group !== null && !validId(group))
    )
      return null
    ids.add(id)
    snapshot.items.push({
      id,
      type,
      position: [...position],
      size: [...size],
      rotation: [...rotation],
      taper,
      thickness,
      group,
      ...(typeof item.part === 'string' && item.part.length <= 24 ? { part: item.part } : {}),
    })
  }
  for (const key of ['yaw', 'pitch', 'zoom', 'perspective', 'light']) {
    if (!validValue(view[key], limits[key])) return null
    snapshot.view[key] = view[key]
  }

  const parents = new Map()
  for (const joint of joints) {
    if (!joint) return null
    const { parent, child, pivot } = joint
    if (!ids.has(parent) || !ids.has(child) || parents.has(child) || !validVector(pivot, jointRange))
      return null
    parents.set(child, parent)
    snapshot.joints.push({ parent, child, pivot: [...pivot] })
  }
  for (const child of parents.keys()) {
    const visited = new Set([child])
    let ancestor = parents.get(child)
    while (ancestor) {
      if (visited.has(ancestor)) return null
      visited.add(ancestor)
      ancestor = parents.get(ancestor)
    }
  }
  if (scene.sculpt !== undefined) {
    const {
      vertices,
      faces,
      blend,
      axisX,
      symmetry = false,
      mask,
      cutters = [],
      splits,
      pose,
      posing = false,
    } = scene.sculpt ?? {}
    if (
      !items.length ||
      !validValue(blend, [0, 1]) ||
      !Array.isArray(vertices) ||
      vertices.length < 4 ||
      vertices.length > maxClayVertices ||
      (axisX !== undefined && !validValue(axisX, [-10000, 10000])) ||
      typeof symmetry !== 'boolean' ||
      !Array.isArray(cutters) ||
      cutters.length >= items.length ||
      !cutters.every((id) => ids.has(id)) ||
      new Set(cutters).size !== cutters.length ||
      (splits !== undefined &&
        (!Array.isArray(splits) ||
          splits.length > vertices.length - 4 ||
          !splits.every(
            (key, i) =>
              Number.isSafeInteger(key) &&
              key >= 0 &&
              Math.floor(key / 65536) < key % 65536 &&
              key % 65536 < vertices.length - splits.length + i,
          ))) ||
      typeof posing !== 'boolean' ||
      (posing && (!pose || !joints.length)) ||
      (pose !== undefined &&
        (!Array.isArray(pose) ||
          pose.length !== joints.length ||
          !pose.every((v) => validVector(v, limits.rotation)))) ||
      (mask !== undefined &&
        (!Array.isArray(mask) ||
          mask.length !== vertices.length ||
          !mask.every((value) => value === 0 || value === 1))) ||
      !Array.isArray(faces) ||
      faces.length < 4 ||
      faces.length > maxClayVertices * 3 ||
      !vertices.every((p) => validVector(p, [-10000, 10000])) ||
      !faces.every(
        (f) =>
          vector(f) &&
          f.every((i) => Number.isInteger(i) && i >= 0 && i < vertices.length) &&
          new Set(f).size === 3,
      )
    )
      return null
    snapshot.sculpt = {
      blend,
      axisX: axisX ?? clayCenterX(vertices),
      symmetry,
      vertices: vertices.map((p) => [...p]),
      faces: faces.map((f) => [...f]),
    }
    if (mask?.includes(1)) snapshot.sculpt.mask = [...mask]
    snapshot.sculpt.cutters = [...cutters]
    if (splits) snapshot.sculpt.splits = [...splits]
    if (pose) {
      snapshot.sculpt.pose = pose.map((v) => [...v])
      snapshot.sculpt.posing = posing
    }
  }
  return snapshot
}

function modelEntry(value, key) {
  if (!value) return null
  const { version, name, scene, mode, created } = value
  if (
    version !== 1 ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 40 ||
    !modes.includes(mode) ||
    !Number.isFinite(created)
  )
    return null
  const snapshot = sceneSnapshot(scene)
  return snapshot && { key, version, name: name.trim(), scene: snapshot, mode, created }
}

export function listModels() {
  const models = []
  let storage
  let keys
  try {
    storage = globalThis.localStorage
    keys = Object.keys(storage)
  } catch {
    return models
  }
  for (const key of keys) {
    if (!key.startsWith(storagePrefix) || !validId(key.slice(storagePrefix.length))) continue
    try {
      const entry = modelEntry(JSON.parse(storage.getItem(key)), key)
      if (entry) models.push(entry)
    } catch {
      // Preserve usable models when a stored entry is damaged.
    }
  }
  return models.sort((a, b) => b.created - a.created)
}

export function saveModel(name, scene, mode) {
  const key = storagePrefix + newId()
  const data = {
    version: 1,
    created: Date.now(),
    name: typeof name === 'string' ? name.trim() : name,
    scene,
    mode,
  }
  const entry = modelEntry(data, key)
  if (!entry) throw new Error('Invalid model')
  const { key: _, ...record } = entry
  globalThis.localStorage.setItem(key, JSON.stringify(record))
  return entry
}

export function deleteModel(key) {
  if (
    typeof key === 'string' &&
    key.startsWith(storagePrefix) &&
    validId(key.slice(storagePrefix.length))
  )
    globalThis.localStorage?.removeItem(key)
}
