import { bitmap, drawItem } from '../scene/canvas.js'
import { id, layer, layerInsertIndex } from '../scene/model.js'
import { layerEditable } from '../scene/hierarchy.js'
import { rasterImage, reliefImage, useRasterCanvas } from '../scene/raster.js'
import { createStudioEngine } from './model.js'
import { studioGuides } from './guides.js'
import { studios } from '../ui/tool-labels.js'
import { sound } from '../audio/sound.js'
import { tilePNG } from '../storage/tile-png.js'

// Store only touched squares. Each square is an ordinary PNG object so existing
// project history, SVG export, playback and comic artwork can share its pixels.
const side = 192
const tileKey = (x, y) => x + ',' + y

function raster(canvas, x, y, raster, key = id()) {
  const { width, height } = canvas
  const item = {
    id: key,
    wash: true,
    raster,
    rasterWidth: width,
    rasterHeight: height,
    m: [1, 0, 0, 1, x, y],
    fill: '#ffffff',
    d: `M0 0H${width}V${height}H0Z`,
  }
  useRasterCanvas(item, canvas)
  return item
}

// A transformed or partially erased sheet remains editable as artwork. Start
// another sheet instead of flattening transformations, masks or vector marks.
function sheetTiles(active, doc) {
  const tiles = new Map()
  for (const item of active.items) {
    if (!item.wash) break
    const [a, b, c, d, x, y] = item.m ?? []
    if (
      a !== 1 ||
      d !== 1 ||
      b !== 0 ||
      c !== 0 ||
      x < 0 ||
      y < 0 ||
      x % side ||
      y % side ||
      item.rasterWidth !== Math.min(side, doc.width - x) ||
      item.rasterHeight !== Math.min(side, doc.height - y) ||
      item.cuts?.length ||
      (item.opacity ?? 1) !== 1 ||
      tiles.has(tileKey(x, y))
    )
      return null
    tiles.set(tileKey(x, y), item)
  }
  if (active.items.length && !tiles.size) return null
  return tiles
}

function saveTiles({ canvas, engine }, before, dirty, light) {
  const next = new Map(before)
  const group = before.values().next().value?.groups ?? [id()]
  for (const [key, [i, j]] of dirty) {
    const old = before.get(key)
    const width = Math.min(side, canvas.width - i)
    const height = Math.min(side, canvas.height - j)
    const tile = bitmap(1, { width, height })
    const ctx = tile.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(canvas, i, j, width, height, 0, 0, width, height)
    const pixels = ctx.getImageData(0, 0, width, height).data
    if (!new Uint32Array(pixels.buffer).some(Boolean)) {
      next.delete(key)
      continue
    }
    const url = tilePNG(pixels, width, height)
    const relief = engine.saveTile(i, j, width, height, tilePNG)
    if (url === old?.raster && relief === old?.relief && (!relief || old.light === light)) continue
    const item = raster(tile, i, j, url, old?.id)
    if (relief) Object.assign(item, { relief, light })
    item.groups = group
    next.set(key, item)
  }
  return next
}

function sample(e, p) {
  return { x: p.x, y: p.y, time: e.timeStamp, p: e.pointerType === 'pen' ? e.pressure : null }
}

function mark(dirty, x, y) {
  const i = x - (x % side),
    j = y - (y % side)
  dirty.set(tileKey(i, j), [i, j])
}
export function createWatercolor({
  state,
  stage,
  coords,
  paper,
  paint,
  commit,
  notify,
  rails,
  panels,
  action,
}) {
  const guides = studioGuides(state, paper, notify)
  let sheet
  function prepare(target, before, pending) {
    const { doc } = state
    if (
      sheet?.target === target &&
      sheet.canvas.width === doc.width &&
      sheet.canvas.height === doc.height &&
      sheet.tiles.size === before.size &&
      [...before].every(([key, item]) => sheet.tiles.get(key) === item)
    )
      return true
    const canvas = bitmap(1, doc)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const engine = createStudioEngine(canvas)
    for (const item of before.values()) {
      const image = rasterImage(item)
      const height = item.relief && reliefImage(item)
      if (!image.ready || (height && !height.ready)) {
        notify(
          image.failed || height?.failed
            ? '화실 그림을 읽을 수 없어요.'
            : '그림을 불러오는 중이에요. 잠시 후 다시 그려 주세요.',
        )
        return false
      }
      drawItem(ctx, item)
      if (height) engine.restoreTile(item.m[4], item.m[5], height.image)
    }
    sheet = { target, canvas, engine, tiles: before, pending }
    return true
  }
  function relight(angle, final = false) {
    const target = state.currentLayer
    if (!layerEditable(target)) return
    const before = sheetTiles(target, state.doc)
    if (!before || !target.items.some((item) => item.relief) || !prepare(target, before, null)) return
    const dirty = new Map()
    sheet.engine.relight(angle, (x, y) => mark(dirty, x, y))
    if (!final) {
      if (target.items.find((item) => item.relief)?.light === angle) {
        state.washPreview = null
        paint()
        return
      }
      state.washPreview = (doc) => ({
        ...doc,
        layers: doc.layers.map((layer) =>
          layer !== target
            ? layer
            : {
                ...target,
                items: [
                  raster(sheet.canvas, 0, 0, 'preview', target.id),
                  ...target.items.slice(before.size),
                ],
              },
        ),
      })
      paint()
      return
    }
    state.washPreview = null
    const next = saveTiles(sheet, before, dirty, angle)
    sheet.tiles = next
    target.items = [...next.values(), ...target.items.slice(before.size)]
    commit()
  }
  function begin(e, p) {
    const { doc, currentLayer: active, wash } = state
    if (wash.tip === 'tape' || wash.tip === 'peel') return guides.begin(p)
    if (!layerEditable(active)) {
      notify('레이어를 표시하고 잠금과 불투명도를 확인해 주세요.')
      return
    }
    const pigment = !['water', 'tissue', 'scrape', 'smudge', 'carve'].includes(wash.tip)
    if (pigment && !wash.load && !(wash.medium === 'oil' && wash.tip === 'knife')) {
      notify('팔레트에서 물감을 묻히거나 물감량을 높여 주세요.')
      return
    }
    const guide = guides.prepare(p)
    if (!guide) return
    if (guide.assist) p = guide.assist(p)
    const tiles = sheetTiles(active, doc)
    if (!tiles?.size && ['scrape', 'smudge', 'carve', 'stamp', 'tissue'].includes(wash.tip)) {
      notify(
        wash.tip === 'stamp' || wash.tip === 'carve'
          ? '먼저 롤러로 판에 잉크를 올려 주세요.'
          : '화실에서 색을 칠한 레이어를 선택하세요.',
      )
      return
    }
    // Clear water can wet a blank sheet before there is anything to save.
    const target = tiles
      ? active
      : sheet?.pending === active
        ? sheet.target
        : layer(studios[wash.medium], 'watercolor')
    const index = tiles ? doc.layers.indexOf(active) : layerInsertIndex(doc.layers, active)
    const before = tiles ?? new Map()
    const rest = target.items.slice(before.size)
    if (!prepare(target, before, tiles ? null : active)) return
    const { canvas, engine } = sheet
    wash.light = target.items.find((item) => item.relief)?.light ?? wash.light
    const drag = {
      t: 'wash',
      active,
      target,
      index,
      rest,
      before,
      pigment,
      last: p,
      time: e.timeStamp,
      assist: guide.assist,
    }
    // Water is transparent. A temporary tint shows where the paper is being
    // wetted, without contaminating sampled pigment or saved pixels.
    if (wash.tip === 'water') drag.waterPath = `M${p.x} ${p.y}l0 0`
    // Only the editor sees the wet surface until release. Pinch and pointer
    // cancellation never add a layer or touch the committed history frame.
    state.washPreview = (current) => {
      const layers = current.layers.slice()
      const items = [raster(canvas, 0, 0, 'preview', target.id), ...rest]
      if (drag.waterPath)
        items.push({ d: drag.waterPath, stroke: '#42acd2', width: wash.size, opacity: 0.15 })
      layers.splice(index, tiles ? 1 : 0, { ...target, items })
      return { ...current, layers }
    }
    sound.start(wash.medium)
    engine.begin(
      {
        ...wash,
        guided: !!guide.assist,
        mask: guide.mask,
        seed: crypto.getRandomValues(new Uint32Array(1))[0],
      },
      sample(e, p),
    )
    paint()
    return drag
  }
  function move(drag, e, p) {
    if (drag.tape) return guides.move(drag, p)
    sound.move(
      Math.hypot(p.x - drag.last.x, p.y - drag.last.y) /
        Math.max(1, e.timeStamp - (drag.previousTime ?? drag.time)),
    )
    drag.previousTime = e.timeStamp
    const follow = (pt) => (drag.assist ? drag.assist(pt) : pt)
    const samples = e.getCoalescedEvents?.()
    if (samples?.length) {
      for (const event of samples)
        if (event.timeStamp >= drag.time) sheet.engine.move(sample(event, follow(coords(event))))
      p = follow(p)
    } else {
      p = follow(p)
      sheet.engine.move(sample(e, p))
    }
    if (drag.waterPath) drag.waterPath += `L${p.x} ${p.y}`
    const angle = sheet.engine.direction
    if (angle != null) stage.style.setProperty('--stroke-direction', angle + 'rad')
    drag.last = p
    paint()
  }
  function cancel(drag) {
    if (drag.tape) return guides.cancel()
    stage.style.removeProperty('--stroke-direction')
    state.washPreview = null
    sheet.engine.cancel()
  }
  function finish(drag, e, p) {
    if (drag.tape) return guides.finish(drag, p)
    stage.style.removeProperty('--stroke-direction')
    if (drag.assist) p = drag.assist(p)
    const { active, target, index, rest, before, pigment, last } = drag
    state.washPreview = null
    if (Math.hypot(last.x - p.x, last.y - p.y) > 0.5) sheet.engine.move(sample(e, p))
    // Each 192px PNG covers a 3×3 block of the engine's 64px working tiles.
    // A long diagonal should never re-encode untouched paint inside its box.
    const dirty = new Map()
    const remaining = sheet.engine.end((x, y) => mark(dirty, x, y))
    const tiles = saveTiles(sheet, before, dirty, state.wash.light)
    sheet.tiles = tiles
    if (!before.size && !tiles.size) return paint()
    if (active !== target) {
      sheet.pending = null
      state.doc.layers.splice(index, 0, target)
      state.pin = target.id
      notify(target.name + ' 레이어를 추가했어요.')
    }
    target.items = [...tiles.values(), ...rest]
    const depleted = pigment && !state.wash.auto
    if (depleted) state.wash.load = remaining
    commit(active.id)
    if (active !== target) rails()
    if (depleted || active !== target || state.panel === 'layers') panels()
  }
  function dry() {
    if (state.washPreview) return
    const target = state.currentLayer
    const tiles = sheetTiles(target, state.doc)
    if (tiles && target.items.some((i) => i.relief)) {
      if (!layerEditable(target) || !prepare(target, tiles, null)) return
      sheet.engine.dry()
      const dirty = new Map()
      for (const item of tiles.values()) if (item.relief) mark(dirty, item.m[4], item.m[5])
      sheet.tiles = saveTiles(sheet, tiles, dirty, state.wash.light)
      target.items = [...sheet.tiles.values(), ...target.items.slice(tiles.size)]
      commit()
    } else if (sheet?.target === target || sheet?.pending === target) sheet.engine.dry()
    notify('물기가 말랐어요. 이제 색을 겹쳐 칠할 수 있어요.')
  }
  return { begin, move, finish, cancel, dry, guides, relight, pick: () => action('pick') }
}
