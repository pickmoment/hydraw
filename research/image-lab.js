import { vectorize } from '../src/io/vectorize.js'
import { drawItem, bitmap } from '../src/scene/canvas.js'
import { geometry } from '../src/scene/geometry.js'
import { project } from '../src/scene/model.js'
import { traceFill } from '../src/geometry/fill.js'
import { looks } from '../src/effects/materials.js'
import { History } from '../src/storage/history.js'
import { openProject } from '../src/storage/project.js'
import { sharedEdges } from './image-edges.js'

const el = (id) => document.getElementById(id)
const paper = el('paper'),
  area = el('area'),
  tip = el('tip'),
  bubble = el('bubble')
const ctx = paper.getContext('2d')
const pressed = (node, value) => node.setAttribute('aria-pressed', String(value))
const pad = 6
const plain = { look: 'plain', lookStrength: 0.75 }
const styles = new Map()
const colors = ['#f7bc52', '#f47761', '#75d2c6', '#719cef', '#45447b']
const tools = [
  { name: '펜', summary: '둥근 펜 · 12 px', detail: '다홍 · 불투명도 85%', size: 12, ink: '#ed513c' },
  { name: '밑그림', summary: '직선', detail: '끝점 맞춤 켜짐', ink: '#137ac6' },
  { name: '채우기', summary: '수채화 · 동화책 65%', detail: '밑그림 경계 · 채색 1', ink: '#ffb63c' },
  { name: '붓결', summary: '48 px · 강도 60%', detail: '처음 닿은 면 안에서만', size: 48 },
  { name: '지우개', summary: '부분 지우기 · 64 px', detail: '현재 레이어', size: 64 },
]
let tool = tools[2],
  locked = false
let paint = colors[0],
  ghost = false,
  offset = false
let source, width, height, labels, items, dividers
let mode, scope, draft, comparing, applied, whole
const selected = new Set(),
  undo = [],
  fills = new Map()

// Draw the example into a bitmap first, so the sails, sky and water follow
// exactly the same conversion and hit-testing path as a local file.
function example() {
  const canvas = bitmap(1, { width: 576, height: 384 })
  const g = canvas.getContext('2d')
  const shape = (color, d) => {
    g.fillStyle = color
    g.fill(new Path2D(d))
  }
  const cream = '#fff2cf',
    blue = '#345883',
    navy = '#203953',
    sea = '#20899c',
    mint = '#7dcac1',
    red = '#ed513c'
  shape('#f8b88d', 'M0 0H576V384H0Z')
  shape('#f77950', 'M419 87a56 56 0 1 0-112 0a56 56 0 1 0 112 0')
  shape(
    cream,
    'M32 68q6-11 26-10q9-25 35-16q23-35 52 4q21-2 24 10q28-1 36 12ZM420 92q4-9 28-9q6-22 28-14q16-25 37 1q17-1 22 12q19 0 23 10Z',
  )
  shape('#9c82ac', 'M0 177L122 114L177 147L268 80L399 172L496 120L576 177V250H0Z')
  shape(cream, 'M218 117L268 80L315 113L282 102L273 116L259 103Z')
  shape(blue, 'M0 98L92 137L134 173L192 151L312 198L425 158L454 162L576 106V254H0Z')
  shape(navy, 'M0 145Q88 164 125 209L240 226L353 218Q436 203 469 180L576 150V248H0Z')
  shape(sea, 'M0 228H576V384H0Z')
  shape(
    mint,
    'M0 228H576V238L372 242L458 248L154 255L303 246L0 241ZM0 300L125 307L0 316ZM576 286L441 294L576 301ZM168 354L385 342L293 356L407 362L89 368Z',
  )
  shape(
    cream,
    'M306 232H425L351 239L396 243L277 248L343 239ZM381 260L487 257L418 264ZM16 269L125 267L78 273Z',
  )
  function boat(x, y, s) {
    g.save()
    g.translate(x, y)
    g.scale(s, s)
    shape(navy, 'M-94 0H84L62 18H-66ZM-2 1V-147H2V1Z')
    shape(red, 'M-9-136L-9-8H-83ZM2-147L40-138L2-129Z')
    shape(cream, 'M9-115Q65-63 71-8H9Z')
    shape(blue, 'M-59 23L65 22L-17 31L33 36L-57 38L-9 32Z')
    g.restore()
  }
  boat(403, 278, 0.52)
  boat(215, 308, 1.16)
  shape(navy, 'M0 310Q44 308 77 338Q110 340 152 384H0ZM576 306Q530 314 513 350Q461 352 419 384H576Z')
  for (const [x, y, s] of [
    [20, 324, 1],
    [55, 342, 0.68],
    [550, 345, 1.28],
    [516, 361, 0.72],
    [480, 373, 0.45],
  ]) {
    g.save()
    g.translate(x, y)
    g.scale(s, s)
    shape(navy, 'M-21 0L-8-26H-16L-4-49H-11L0-83L12-49H5L18-26H9L24 0Z')
    g.restore()
  }
  return canvas
}

// The app returns overlapping anti-aliased paths. Assign each pixel to its
// strongest covering path instead of treating every path as a separate line.
function labelMap(pixels, shapes) {
  const { width: w, height: h } = pixels
  const ids = new Uint16Array(w * h)
  const coverage = new Uint8Array(w * h)
  const g = bitmap(1, pixels).getContext('2d', { willReadFrequently: true })
  shapes.forEach((item, n) => {
    const box = geometry(item).inkBounds
    const left = Math.max(0, Math.floor(box.x)),
      top = Math.max(0, Math.floor(box.y))
    const sw = Math.min(w - left, Math.ceil(box.x + box.w) - left)
    const sh = Math.min(h - top, Math.ceil(box.y + box.h) - top)
    if (!sw || !sh) return
    g.clearRect(0, 0, w, h)
    g.fill(new Path2D(item.d), item.rule)
    const { data } = g.getImageData(left, top, sw, sh)
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        const i = (y + top) * w + x + left
        const alpha = data[4 * (y * sw + x) + 3]
        if (pixels.data[4 * i + 3] && alpha >= 100 && alpha >= coverage[i]) {
          ids[i] = n + 1
          coverage[i] = alpha
        }
      }
  })
  // Curves on the two sides of a boundary are fitted independently. Close
  // unlabeled seams by propagating the nearest face through source ink only.
  const queue = new Uint32Array(ids.length)
  let end = 0
  for (let i = 0; i < ids.length; i++) if (ids[i]) queue[end++] = i
  for (let k = 0; k < end; k++) {
    const i = queue[k]
    const visit = (j) => {
      if (!ids[j] && pixels.data[4 * j + 3]) {
        ids[j] = ids[i]
        queue[end++] = j
      }
    }
    if (i % w) visit(i - 1)
    if ((i + 1) % w) visit(i + 1)
    if (i >= w) visit(i - w)
    if (i + w < ids.length) visit(i + w)
  }
  return ids
}

function convert(canvas) {
  const w = canvas.width,
    h = canvas.height
  const pixels = canvas.getContext('2d').getImageData(0, 0, w, h)
  const shapes = vectorize(pixels, 12, Math.max(1, Math.ceil((w * h) / 3500)), 160)
  if (!shapes.length) throw Error('색이 있는 이미지로 다시 시도해 주세요.')
  const ids = labelMap(pixels, shapes)
  const paths = sharedEdges(ids, w, h, pad)
  if (!paths.length) throw Error('경계를 찾지 못했습니다.')
  cancelAim()
  source = canvas
  width = w
  height = h
  items = shapes.map((item, i) => ({ ...item, id: 'face-' + i, m: [1, 0, 0, 1, pad, pad] }))
  dividers = paths
  labels = ids
  paper.width = (w + 2 * pad) * 2
  paper.height = (h + 2 * pad) * 2
  selected.clear()
  fills.clear()
  undo.length = 0
  ghost = false
  applied = { all: plain, local: new Map() }
  whole = draft = { look: 'storybook', lookStrength: 0.65 }
  mode = 'style'
  scope = 'all'
  comparing = false
  el('error').textContent = ''
  refresh()
}

function result() {
  if (scope === 'all') return { ...applied, all: draft }
  const local = new Map(applied.local)
  for (const i of selected) {
    if (draft.look === 'plain') local.delete(i)
    else local.set(i, draft)
  }
  return { all: whole, local }
}
function styled(item, style) {
  return style && style.look !== 'plain' ? { ...item, ...style } : item
}
function render() {
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.clearRect(0, 0, width + 2 * pad, height + 2 * pad)
  if (mode === 'original' || (mode === 'sketch' && ghost)) {
    ctx.globalAlpha = mode === 'original' ? 1 : 0.24
    ctx.drawImage(source, pad, pad)
    ctx.globalAlpha = 1
  }
  if (mode === 'sketch') {
    for (const [d, color] of fills) {
      ctx.fillStyle = color
      ctx.fill(new Path2D(d), 'evenodd')
    }
    ctx.strokeStyle = '#266bb3'
    ctx.lineWidth = 1.4
    ctx.setLineDash([4, 3])
    for (const d of dividers) ctx.stroke(new Path2D(d))
    ctx.setLineDash([])
  }
  if (mode !== 'style' && mode !== 'cursor') return
  const state = comparing ? applied : result()
  ctx.save()
  items.forEach((item, i) => drawItem(ctx, styled(item, state.local.get(i)), state.all))
  ctx.translate(pad, pad)
  if (mode === 'style' && scope !== 'all' && !comparing) {
    ctx.lineWidth = 1.8
    ctx.strokeStyle = 'white'
    for (const i of selected) ctx.stroke(new Path2D(items[i].d))
    ctx.strokeStyle = '#383bcc'
    ctx.setLineDash([4, 3])
    for (const i of selected) ctx.stroke(new Path2D(items[i].d))
  }
  ctx.restore()
}
const percent = (s) => Math.round(s.lookStrength * 100) + '%'
const description = (s) => looks[s.look].name + (s.look === 'plain' ? '' : ' ' + percent(s))
const toolStatus = () => tool.name + ' · ' + tool.summary
function refresh() {
  const sketch = mode === 'sketch',
    all = scope === 'all'
  for (const button of el('modes').children) {
    const active = mode === button.dataset.mode
    pressed(button, active)
    el(button.dataset.mode).hidden = !active
  }
  el('download').hidden = mode === 'original' || mode === 'cursor'
  el('offset').hidden = mode === 'original'
  pressed(el('offset'), offset)
  area.classList.toggle('aim', offset && mode !== 'original')
  pressed(el('ghost'), ghost)
  pressed(el('locked'), locked)
  for (const button of el('tools').children) pressed(button, button.textContent === tool.name)
  el('status').classList.toggle('warn', mode === 'cursor' && locked)
  for (const button of el('paintColors').children) pressed(button, button.dataset.color === paint)
  el('clearPaint').disabled = !fills.size
  for (const button of el('scopes').children) pressed(button, scope === button.dataset.scope)
  el('scopeInfo').textContent = all
    ? '면 화풍 위에 전체 화풍이 더해집니다.'
    : scope === 'face'
      ? '여러 면을 차례로 누르세요. 다시 누르면 선택에서 빠집니다.'
      : '한 면을 누르면 같은 색인 면을 모두 선택합니다. 다시 누르면 빠집니다.'
  el('choice').textContent = all ? '모든 도형' : selected.size + '개 선택'
  for (const [key, button] of styles) pressed(button, draft.look === key)
  el('strength').value = draft.lookStrength * 100
  el('strength').disabled = draft.look === 'plain'
  el('percent').textContent = draft.look === 'plain' ? '효과 없음' : percent(draft)
  pressed(el('compare'), comparing)
  el('compare').textContent = comparing ? '미리보기로 복귀' : '적용 전 보기'
  el('clear').disabled = all || !selected.size
  el('apply').disabled = comparing || (!all && !selected.size)
  el('undo').disabled = !undo.length
  el('status').textContent =
    mode === 'cursor'
      ? locked
        ? '레이어 잠김 · ' + tool.name
        : toolStatus()
      : sketch
        ? '시험 채색 · ' + paint.toUpperCase() + ' · ' + fills.size + '곳'
        : mode === 'original'
          ? '변환 전 이미지'
          : comparing
            ? '적용 전 · 전체 ' + description(applied.all)
            : (all ? '전체' : selected.size + '면') +
              ' · ' +
              description(draft) +
              (all ? '' : ' · 전체 ' + description(whole))
  el('info').textContent =
    mode === 'cursor'
      ? '커서 예시 · ' + tool.detail
      : width +
        ' × ' +
        height +
        ' px　·　' +
        items.length +
        '개 도형　·　' +
        dividers.length +
        '개 밑그림 선'
  el('save').textContent = (sketch ? '밑그림' : '화풍 적용본') + ' 받기 (.hydraw)'
  el('save').disabled = !sketch && comparing
  el('saveNote').textContent = sketch
    ? '원본과 시험 색은 파일에 포함되지 않습니다.'
    : '미리보기까지 포함한 도형을 저장합니다. 선택 테두리와 원본 사진은 제외됩니다.'
  render()
}
function change(next) {
  comparing = false
  draft = { ...draft, ...next }
  if (scope === 'all') whole = draft
  refresh()
}
for (const [look, { name }] of Object.entries(looks)) {
  const button = document.createElement('button')
  const thumb = bitmap(1, { width: 96, height: 50 })
  const g = thumb.getContext('2d')
  for (const [fill, d] of [
    ['#ffbb8d', 'M0 0H96V50H0Z'],
    ['#f35543', 'M68 19a13 13 0 1 1-26 0a13 13 0 1 1 26 0'],
    ['#377484', 'M0 38L29 12L59 40L96 17V50H0Z'],
    ['#243652', 'M0 26L66 50H0Z'],
  ])
    drawItem(g, { fill, d }, { look, lookStrength: 0.92 })
  button.append(thumb, name)
  button.onclick = () => change({ look })
  styles.set(look, button)
  el('styles').append(button)
}
for (const [index, color] of colors.entries()) {
  const button = document.createElement('button')
  button.style.background = color
  button.dataset.color = color
  button.setAttribute('aria-label', ['노랑', '다홍', '민트', '파랑', '남색'][index])
  button.onclick = () => {
    paint = color
    refresh()
  }
  el('paintColors').append(button)
}
for (const sample of tools) {
  const button = document.createElement('button')
  button.textContent = sample.name
  button.onclick = () => {
    tool = sample
    refresh()
  }
  el('tools').append(button)
}
el('locked').onclick = () => {
  locked = !locked
  refresh()
}
for (const button of el('modes').children)
  button.onclick = () => {
    cancelAim()
    mode = button.dataset.mode
    comparing = false
    refresh()
  }
for (const button of el('scopes').children)
  button.onclick = () => {
    const next = button.dataset.scope
    if ((next === 'all') !== (scope === 'all')) {
      selected.clear()
      draft = next === 'all' ? whole : { look: 'print', lookStrength: 0.8 }
    }
    scope = next
    change({})
  }
el('strength').oninput = (e) => change({ lookStrength: e.target.value / 100 })
el('compare').onclick = () => {
  comparing = !comparing
  refresh()
}
el('clear').onclick = () => {
  selected.clear()
  change({})
}
el('apply').onclick = () => {
  undo.push(applied)
  applied = result()
  selected.clear()
  refresh()
  el('status').textContent = '적용 완료 · ' + description(draft)
}
el('undo').onclick = () => {
  applied = undo.pop()
  selected.clear()
  scope = 'all'
  change(applied.all)
  el('status').textContent = '한 단계 취소 · 전체 ' + description(applied.all)
}
el('offset').onclick = () => {
  cancelAim()
  offset = !offset
  refresh()
}
el('ghost').onclick = () => {
  ghost = !ghost
  refresh()
}
el('clearPaint').onclick = () => {
  fills.clear()
  refresh()
}

function hit(e) {
  const box = paper.getBoundingClientRect()
  const y = e.clientY - (offset ? 56 : 0)
  const px = Math.floor(((e.clientX - box.left) * (width + 2 * pad)) / box.width)
  const py = Math.floor(((y - box.top) * (height + 2 * pad)) / box.height)
  const x = px - pad,
    row = py - pad
  const index = x < 0 || row < 0 || x >= width || row >= height ? -1 : labels[row * width + x] - 1
  return { px, py, index, y }
}
function targets(index) {
  if (scope === 'face') return [index]
  const seed = items[index]
  return items.flatMap((item, i) =>
    item.fill === seed.fill && item.opacity === seed.opacity ? [i] : [],
  )
}
function choose(e) {
  if (mode === 'cursor') return
  const { px, py, index } = hit(e)
  if (mode !== 'sketch' && index < 0) {
    el('status').textContent = '그림 안의 색 면을 선택하세요.'
    return
  }
  if (mode === 'sketch') {
    const region = traceFill({ width: width + 2 * pad, height: height + 2 * pad, dividers }, px, py)
    if (!region) {
      el('status').textContent = '열린 경계입니다. 다른 면을 선택하세요.'
      return
    }
    if (fills.get(region.d) === paint) fills.delete(region.d)
    else fills.set(region.d, paint)
    refresh()
  } else if (scope !== 'all' && !comparing) {
    const group = targets(index)
    const remove = group.every((i) => selected.has(i))
    for (const i of group)
      if (remove) selected.delete(i)
      else selected.add(i)
    refresh()
  }
}
function showAim(e) {
  const { index, y, px, py } = hit(e)
  const rect = area.getBoundingClientRect()
  const x = e.clientX - rect.left,
    top = y - rect.top
  const demo = mode === 'cursor'
  const outside = px < 0 || py < 0 || px >= width + 2 * pad || py >= height + 2 * pad
  const diameter =
    demo && tool.size
      ? Math.max(8, (tool.size * paper.getBoundingClientRect().width) / (width + 2 * pad))
      : 18
  tip.hidden = outside
  tip.style.width = tip.style.height = diameter + 'px'
  tip.style.backgroundColor = demo ? (tool.ink ?? 'transparent') : 'transparent'
  tip.style.left = x + 'px'
  tip.style.top = top + 'px'
  const label = index < 0 ? '색 면 없음' : '면 ' + (index + 1) + ' · ' + items[index].fill.toUpperCase()
  bubble.firstElementChild.textContent = demo
    ? toolStatus()
    : mode === 'sketch'
      ? '시험 채색 · ' + paint.toUpperCase()
      : comparing
        ? '적용 전'
        : (scope === 'all' ? '전체' : '부분') + ' · ' + description(draft)
  bubble.lastElementChild.textContent = outside
    ? '그림 밖입니다'
    : demo
      ? locked
        ? '레이어가 잠겨 있어요'
        : tool.detail
      : label +
        (scope === 'color' && index >= 0 && mode === 'style' ? ' · ' + targets(index).length + '개' : '')
  bubble.hidden = false
  const w = bubble.offsetWidth,
    h = bubble.offsetHeight
  const fixed = demo && el('position').value === 'fixed'
  const left = Math.max(4, Math.min(rect.width - w - 4, (fixed ? rect.width / 2 : x) - w / 2))
  const above = top - h - diameter / 2 - 12
  const below = top + Math.max(diameter / 2 + 12, offset ? 90 : 52)
  bubble.style.left = left + 'px'
  bubble.style.top =
    (fixed || outside
      ? 4
      : above >= 4
        ? above
        : below + h < rect.height - 4
          ? below
          : rect.height - h - 4) + 'px'
}
const contacts = new Set()
let active = null
function cancelAim() {
  active = null
  tip.hidden = bubble.hidden = true
}
area.onpointerdown = (e) => {
  if (mode === 'original' || e.button !== 0) return
  area.setPointerCapture(e.pointerId)
  contacts.add(e.pointerId)
  if (contacts.size > 1) return cancelAim()
  active = e.pointerId
  showAim(e)
}
area.onpointermove = (e) => {
  if (mode === 'original') return
  if (active === e.pointerId || (!contacts.size && e.pointerType === 'mouse' && e.target === paper))
    showAim(e)
  else if (!contacts.size) cancelAim()
}
area.onpointerleave = () => {
  if (active === null) cancelAim()
}
area.oncontextmenu = (e) => e.preventDefault()
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  area.addEventListener(type, (e) => {
    contacts.delete(e.pointerId)
    if (active !== e.pointerId) return
    cancelAim()
    if (type === 'pointerup') choose(e)
  })
}
window.addEventListener('blur', () => {
  contacts.clear()
  cancelAim()
})

let attempt = 0
el('sample').onclick = () => {
  attempt++
  convert(example())
}
el('load').onclick = () => el('file').click()
el('file').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  const current = ++attempt
  let image
  try {
    image = await createImageBitmap(file)
    if (current !== attempt) return
    const canvas = bitmap(Math.min(1, 576 / Math.max(image.width, image.height)), image)
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    convert(canvas)
  } catch {
    if (current === attempt)
      el('error').textContent =
        '이미지를 변환할 수 없습니다. 색이 있는 PNG, JPG, WebP 또는 BMP를 골라 주세요.'
  } finally {
    image?.close()
  }
}
el('save').onclick = () => {
  const sketch = mode === 'sketch'
  const doc = project(
    { name: sketch ? '이미지 밑그림' : '이미지 화풍' },
    { width: width + 2 * pad, height: height + 2 * pad },
  )
  const layer = doc.layers[0]
  layer.name = doc.name
  if (sketch) layer.dividers = dividers
  else {
    const state = result()
    if (state.all.look !== 'plain') Object.assign(doc, state.all)
    layer.items = items.map((item, i) => styled(item, state.local.get(i)))
  }
  const json = JSON.stringify(new History(doc).snapshot())
  openProject(JSON.parse(json))
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const a = document.createElement('a')
  a.download = doc.name + '.hydraw'
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
convert(example())
