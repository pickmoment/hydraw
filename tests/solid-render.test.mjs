import test from 'node:test'
import assert from 'node:assert/strict'
import { rotation, solidMesh } from '../src/solid/mesh.js'
import { projectPoint, renderSolid, screenDelta, vanishingPoints } from '../src/solid/render.js'
import { addSolid, createScene, types } from '../src/solid/scene.js'

const close = (a, b) =>
  assert.ok(
    a.every((v, i) => Math.abs(v - b[i]) < 1e-6),
    a + ' != ' + b,
  )

test('camera respects world axes and inverts screen drags at the chosen depth', () => {
  close(projectPoint([7, 8, 9], {}), [307, 242, 9])
  close(projectPoint([7, 8, 9], { yaw: 90 }), [291, 242, 7])
  close(projectPoint([7, 8, 9], { pitch: 90 }), [307, 259, 8])
  close(rotation([90, 90, 90])([1, 2, 3]), [3, 2, -1])
  const point = [55, -82, 113]
  for (const perspective of [0, 0.5, 1]) {
    const view = { yaw: -38, pitch: 26, zoom: 1.7, perspective }
    const [x, y, z] = projectPoint(point, view)
    const shift = screenDelta(21, -33, view, z)
    close(
      projectPoint(
        point.map((v, i) => v + shift[i]),
        view,
      ),
      [x + 21, y - 33, z],
    )
    assert.equal(vanishingPoints(view).length, perspective ? 3 : 0)
  }
})

test('primitive meshes meet their declared extents and produce editable, finite contours', () => {
  for (const type of Object.keys(types)) {
    const scene = createScene()
    const item = addSolid(scene, type, [0, 0, 0])
    const { vertices, faces } = solidMesh(item)
    assert.ok(faces.every((f) => f.length === 3 && f.every((i) => vertices[i])))
    const extent = [0, 1, 2].map((axis) => {
      const coords = vertices.map((p) => p[axis])
      return Math.max(...coords) - Math.min(...coords)
    })
    close(extent, type === 'plane' ? [item.size[0], 0, item.size[2]] : item.size)
    const { svg, paths, centers } = renderSolid(scene, 'outline')
    assert.deepEqual(centers[item.id], [300, 250])
    assert.ok(svg.includes('data-solid-id="' + item.id + '"'), type)
    assert.ok(paths.length > 0 && paths.every((p) => p.startsWith('M') && p.endsWith('Z')), type)
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
  }
})

test('an edge-on plane can still be selected and a torus retains its hole', () => {
  const scene = createScene()
  scene.view = {}
  const sheet = addSolid(scene, 'plane', [0, 0, 0])
  assert.ok(renderSolid(scene, 'lines').svg.includes(sheet.id))
  scene.items = []
  addSolid(scene, 'torus', [0, 0, 0])
  scene.view.pitch = 89
  const rings = renderSolid(scene, 'outline').paths
  assert.equal(rings.length, 2)
  assert.ok(rings.every((p) => p.endsWith('Z')))
})

test('an enclosing foreground solid hides rear contours and picking areas, xray retains hidden edges', () => {
  const scene = createScene()
  scene.view = {}
  const front = addSolid(scene, 'box', [0, 0, 60])
  front.size = [150, 150, 35]
  const clean = renderSolid(scene, 'lines')
  const rear = addSolid(scene, 'sphere', [0, 0, -70])
  const result = renderSolid(scene, 'lines')
  assert.deepEqual(result.paths, clean.paths)
  assert.ok(!result.svg.includes(rear.id))
  const xray = renderSolid(scene, 'xray')
  assert.ok(xray.svg.includes(rear.id))
  assert.match(xray.svg, /stroke-dasharray=/)
  assert.ok(xray.paths.length > renderSolid(scene, 'structure').paths.length)
})

test('a union retains coincident outer edges and removes internal contact lines', () => {
  const scene = createScene()
  scene.view = {}
  const a = addSolid(scene, 'box', [0, 0, 0]),
    b = addSolid(scene, 'box', [0, 0, 0])
  a.size = b.size = [100, 100, 40]
  for (const offset of [0, 40, 100]) {
    b.position[0] = offset
    const { paths } = renderSolid(scene, 'outline')
    assert.equal(paths.length, 1)
    assert.match(paths[0], /Z$/)
    assert.ok(paths[0].includes(String(350 + offset) + ' 300'))
  }
})

test('intersecting spheres produce one shared seam and a closed outer contour', () => {
  const scene = createScene()
  scene.view = {}
  for (const x of [-20, 20]) addSolid(scene, 'sphere', [x, 0, 0]).size = [100, 100, 100]
  const { paths } = renderSolid(scene, 'lines')
  assert.equal(paths.length, 3)
  assert.ok(paths.some((p) => /^M300 [\d.]+L300 [\d.]+$/.test(p)))
  const union = renderSolid(scene, 'outline').paths
  assert.equal(union.length, 1)
  assert.match(union[0], /Z$/)
})

test('volume selection preserves contours, light and construction add independent guide lines', () => {
  const scene = createScene()
  const item = addSolid(scene, 'capsule', [10, -15, 20])
  item.rotation = [35, 12, 74]
  const volume = renderSolid(scene)
  scene.view.light = 135
  const changed = renderSolid(scene)
  assert.notEqual(changed.svg, volume.svg)
  const selected = renderSolid(scene, 'volume', [item.id])
  assert.match(selected.svg, /#4f52d9/)
  for (const result of [changed, selected, renderSolid(scene, 'lines')])
    assert.deepEqual(result.paths, volume.paths)
  assert.ok(renderSolid(scene, 'structure').paths.length > volume.paths.length)
  const lit = renderSolid(scene, 'light')
  assert.ok(lit.paths.length > volume.paths.length)
  scene.view.light = 315
  assert.notDeepEqual(renderSolid(scene, 'light').paths, lit.paths)
})

test('hemisphere cut gives a flat bottom and beveling changes a box without changing its dimensions', () => {
  const scene = createScene()
  scene.view = {}
  const sphere = addSolid(scene, 'sphere', [0, 0, 0])
  sphere.taper = 1
  const hemisphere = renderSolid(scene, 'outline')
  assert.equal(hemisphere.bounds[sphere.id].bottom, 250)
  assert.equal(hemisphere.paths.length, 1)
  assert.ok(hemisphere.paths[0].endsWith('Z'))
  scene.items = []
  const box = addSolid(scene, 'box', [0, 0, 0])
  const sharp = renderSolid(scene, 'outline')
  for (const radius of [0.25, 0.6, 1]) {
    box.taper = radius
    const rounded = renderSolid(scene, 'outline')
    assert.deepEqual(rounded.bounds, sharp.bounds)
    assert.notDeepEqual(rounded.paths, sharp.paths)
    assert.equal(rounded.paths.length, 1)
    assert.ok(rounded.paths[0].endsWith('Z'))
  }
  scene.view = createScene().view
  for (const rotation of [
    [12, 65, 32],
    [36, 15, 96],
    [84, 95, 44],
  ]) {
    box.rotation = rotation
    const oblique = renderSolid(scene, 'outline')
    assert.equal(oblique.paths.length, 1)
    assert.ok(oblique.paths[0].endsWith('Z'))
  }
})
