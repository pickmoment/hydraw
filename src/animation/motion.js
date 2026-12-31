import paper from 'paper'
import { geometry, transformedBounds } from '../scene/geometry.js'
import { pigment } from '../scene/gradient.js'
import { render } from '../scene/render.js'
import { escape as esc } from '../shared/escape.js'
import { validEase, progress } from './easing.js'
import { easingField, bindEasing } from './easing-editor.js'

const rest = {
  x: 0,
  y: 0,
  rotation: 0,
  scale: 100,
  opacity: 100,
  ease: 'linear',
  visibility: 'inherit',
  color: '#4f52d9',
  tint: 0,
}
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const idOk = (id) => typeof id === 'string' && /^[\w-]+$/.test(id)
const inRange = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
const coord = (n) => inRange(n, -100000, 100000)
const hex = (c) => typeof c === 'string' && /^#[\da-f]{6}$/i.test(c)
function validState(k) {
  return (
    record(k) &&
    coord(k.x) &&
    coord(k.y) &&
    coord(k.rotation) &&
    inRange(k.scale, 1, 2000) &&
    inRange(k.opacity, 0, 100) &&
    validEase(k.ease) &&
    ['inherit', 'show', 'hide'].includes(k.visibility) &&
    hex(k.color) &&
    inRange(k.tint, 0, 100)
  )
}
function validKeys(keys, count) {
  if (!Array.isArray(keys)) return false
  let last = -1
  for (const k of keys) {
    if (!validState(k) || !Number.isSafeInteger(k.index) || k.index <= last || k.index >= count)
      return false
    last = k.index
  }
  return true
}

export function validMotion(motion, count = Infinity) {
  if (!record(motion) || Object.keys(motion).some((k) => !['tracks', 'poses'].includes(k))) return false
  const { tracks = [], poses = [] } = motion
  if (!Array.isArray(tracks) || !Array.isArray(poses)) return false
  const parents = new Map()
  for (const t of tracks) {
    if (
      !record(t) ||
      !idOk(t.id) ||
      parents.has(t.id) ||
      !validKeys(t.keys, count) ||
      !coord(t.pivotX) ||
      !coord(t.pivotY) ||
      (t.parent !== undefined && (!idOk(t.parent) || t.parent === 'camera' || t.id === 'camera'))
    )
      return false
    parents.set(t.id, t.parent)
  }
  // Missing parents are allowed when a part isn't drawn in every cel.
  for (const id of parents.keys()) {
    let depth = 0
    for (let p = parents.get(id); p; p = parents.get(p)) if (++depth > 32) return false
  }
  for (const pose of poses) {
    if (
      !record(pose) ||
      typeof pose.name !== 'string' ||
      !pose.name.trim() ||
      pose.name.length > 40 ||
      !Array.isArray(pose.parts)
    )
      return false
    const ids = new Set()
    for (const part of pose.parts) {
      if (
        !record(part) ||
        !idOk(part.id) ||
        ids.has(part.id) ||
        part.id === 'camera' ||
        !validState(part.state)
      )
        return false
      ids.add(part.id)
    }
  }
  return true
}

const findTrack = (motion, id) => motion?.tracks?.find((t) => t.id === id)
export function hasKey(motion, layerId, index) {
  return !!findTrack(motion, layerId)?.keys.some((k) => k.index === index)
}

export function shiftMotion(motion, index, delta) {
  if (!motion?.tracks || !delta) return motion
  return {
    ...motion,
    tracks: motion.tracks.map((t) => ({
      ...t,
      keys: t.keys
        .filter((k) => k.index < index || k.index + delta >= index)
        .map((k) => (k.index < index ? k : { ...k, index: k.index + delta })),
    })),
  }
}

const mix = (a, b, t) => a + (b - a) * t
function blend(a, b, t) {
  const channel = (c, i) => parseInt(c.slice(i, i + 2), 16)
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(mix(channel(a, i), channel(b, i), t))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
function sample(track, index) {
  const keys = track?.keys
  if (!keys?.length) return rest
  const i = keys.findIndex((k) => k.index >= index)
  if (i < 0) return keys.at(-1)
  const b = keys[i]
  if (!i || b.index === index) return b
  const a = keys[i - 1]
  const t = progress(a.ease, (index - a.index) / (b.index - a.index))
  const key = { ...a, index }
  for (const k of ['x', 'y', 'rotation', 'scale', 'opacity', 'tint']) key[k] = mix(a[k], b[k], t)
  // Weight hue by tint strength so untinted keys don't introduce a color cast.
  if (key.tint) key.color = blend(a.color, b.color, (b.tint * t) / key.tint)
  return key
}

// Apply the inverse camera pose once, then concatenate joints in drawing space.
// Track pivots and parent links belong to the whole rig, independent of keys.
function transforms(doc, motion, index) {
  const tracks = new Map(motion.tracks?.map((t) => [t.id, t]))
  const camera = sample(tracks.get('camera'), index)
  const cx = doc.width / 2,
    cy = doc.height / 2
  const view = new paper.Matrix()
    .translate(cx, cy)
    .rotate(-camera.rotation)
    .scale(camera.scale / 100)
    .translate(-cx - camera.x, -cy - camera.y)
  const root = { matrix: view, opacity: 1, visible: true }
  const cache = new Map()
  function resolve(id) {
    if (!id || !tracks.has(id) || id === 'camera') return root
    if (cache.has(id)) return cache.get(id)
    const track = tracks.get(id)
    const parent = resolve(track.parent)
    const key = sample(track, index)
    const { pivotX, pivotY } = track
    const matrix = parent.matrix
      .clone()
      .translate(pivotX + key.x, pivotY + key.y)
      .rotate(key.rotation)
      .scale(key.scale / 100)
      .translate(-pivotX, -pivotY)
    const result = {
      matrix,
      key,
      opacity: parent.opacity * (key.opacity / 100),
      visible: parent.visible && key.visibility !== 'hide',
    }
    cache.set(id, result)
    return result
  }
  return resolve
}

function tintPaint(item, key) {
  const tint = (c) => {
    if (!c || c === 'none') return c
    const from = pigment(c)
    return hex(from) ? blend(from, key.color, key.tint / 100) : c
  }
  const copy = { ...item }
  if (item.fill) copy.fill = tint(item.fill)
  if (item.stroke && typeof item.stroke === 'string') copy.stroke = tint(item.stroke)
  if (item.gradient) copy.gradient = { ...item.gradient, end: tint(item.gradient.end) }
  if (item.contourFills) copy.contourFills = item.contourFills.map(tint)
  for (const k of ['patches', 'underpaint']) if (item[k]) copy[k] = item[k].map((p) => tintPaint(p, key))
  return copy
}

export function motionDoc(doc, motion, index) {
  if (!motion?.tracks?.length) return doc
  const resolve = transforms(doc, motion, index)
  const layers = doc.layers.map((layer) => {
    const { matrix, key, opacity, visible } = resolve(layer.id)
    const moved = !matrix.isIdentity()
    if (!moved && !key) return layer
    const next = {
      ...layer,
      opacity: layer.opacity * opacity,
      visible: visible && (key?.visibility === 'show' || layer.visible),
    }
    if (moved && layer.dividers)
      next.dividers = layer.dividers.map((d) => {
        if (!paper.project) paper.setup([1, 1])
        const path = new paper.Path({ pathData: d, insert: false })
        path.transform(matrix)
        return path.pathData
      })
    if (moved || key?.tint)
      next.items = layer.items.map((item) => {
        const copy = key?.tint && !item.raster ? tintPaint(item, key) : item
        if (!moved) return copy
        const m = item.m ? matrix.clone().append(new paper.Matrix(...item.m)) : matrix
        return { ...copy, m: m.values }
      })
    return next
  })
  return { ...doc, layers }
}

function makeTrack(doc, id) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  const layer = doc.layers.find((l) => l.id === id)
  for (const item of layer?.items ?? []) {
    const box = geometry(item).bounds
    const { x, y, w, h } = item.m ? transformedBounds(box, ...item.m) : box
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x + w)
    bottom = Math.max(bottom, y + h)
  }
  const x = (left + right) / 2,
    y = (top + bottom) / 2
  return { id, keys: [], pivotX: coord(x) ? x : doc.width / 2, pivotY: coord(y) ? y : doc.height / 2 }
}

function setKey(track, index, state) {
  const keys = track.keys.filter((k) => k.index !== index)
  if (!track.keys.length && index > 0) keys.push({ ...rest, index: 0 })
  keys.push({ ...state, index })
  return { ...track, keys: keys.sort((a, b) => a.index - b.index) }
}

const option = (value, name) => `<option value="${esc(value)}">${esc(name)}</option>`
const number = (name, title, min = -100000, max = 100000) =>
  `<label>${title}<input name="${name}" type="number" required step="any" min="${min}" max="${max}"></label>`
const round = (n) => Math.round(n * 1000) / 1000

export function openMotion({ doc, motion = {}, index, count, layerId, save, notify }) {
  const modal = document.querySelector('#modal')
  const layers = [...doc.layers].reverse()
  const layerOption = (l) => option(l.id, l.name)
  modal.innerHTML = `<div class="heading"><h2 id="modal-title">레이어·카메라 · ${index + 1} / ${count} 프레임</h2>
    <button type="button" aria-label="닫기" class="motion-close">×</button></div>
    <form class="motion-form">
    <section class="stack">
      <label>모션 대상<select name="targetId">${layers.map(layerOption).join('')}${option('camera', '카메라')}</select></label>
      <div class="small" data-motion-help></div>
      <div class="motion-preview"><div><canvas aria-label="모션 미리보기"></canvas><i></i></div></div>
      <div class="line"><span class="small">미리보기에서 끌어 이동</span>
        <button type="button" class="soft" name="pivot" aria-pressed="false">회전축 지정</button></div>
      <details><summary>포즈 · 표정 보관함</summary>
        <p class="small">카메라를 제외한 모든 레이어의 움직임과 표시 상태를 저장해요.</p>
        <div class="row"><input name="poseName" maxlength="40" placeholder="포즈 이름" aria-label="포즈 이름">
          <button type="button" class="soft" name="remember">포즈 저장</button></div>
        <div class="row"><select name="pose" aria-label="저장한 포즈"></select>
          <button type="button" class="soft" name="recall">적용</button>
          <button type="button" class="soft danger" name="forget">삭제</button></div>
      </details>
    </section>
    <section class="stack">
      <div class="motion-grid">
        ${number('x', '이동 X (px)')}${number('y', '이동 Y (px)')}
        ${number('rotation', '회전 (°)')}${number('scale', '크기 (%)', 1, 2000)}
      </div>
      <div class="motion-grid" data-layer>
        ${number('opacity', '불투명도 (%)', 0, 100)}
        <label>표정 · 표시<select name="visibility"><option value="inherit">원본대로</option><option value="show">보이기</option><option value="hide">숨기기</option></select></label>
        <label>벡터 색상<input type="color" name="color"></label>
        ${number('tint', '색상 강도 (%)', 0, 100)}
      </div>
      ${easingField('ease', '다음 키까지 · 속도 스타일')}
      <details data-layer><summary>관절 · 모든 프레임에 적용</summary>
        <label>부모 레이어<select name="parentId"></select></label>
        <div class="motion-grid">${number('pivotX', '회전축 X')}${number('pivotY', '회전축 Y')}</div>
      </details>
      <div class="line"><button type="button" class="soft" name="neutral">기본 자세</button>
      <button type="button" class="soft danger" name="removeKey">현재 키 삭제</button></div>
      <p class="small" role="status"></p>
    </section>
    <footer class="row"><button type="button" class="soft" name="cancel">취소</button>
      <button class="primary">키프레임 저장</button></footer></form>`
  const form = modal.querySelector('.motion-form')
  const f = form.elements
  const timing = bindEasing(f.ease)
  const canvas = form.querySelector('canvas')
  const marker = form.querySelector('i')
  const status = form.querySelector('[role=status]')
  const close = () => modal.close()
  f.cancel.onclick = modal.querySelector('.motion-close').onclick = close
  const draft = { ...motion, tracks: [...(motion.tracks ?? [])], poses: [...(motion.poses ?? [])] }
  let id = layerId === 'camera' || layers.some((l) => l.id === layerId) ? layerId : layers[0].id
  let changed = false
  const trackFor = (id) => findTrack(draft, id) ?? makeTrack(doc, id)
  function put(track) {
    const idx = draft.tracks.findIndex((t) => t.id === track.id)
    if (idx < 0) draft.tracks.push(track)
    else draft.tracks[idx] = track
    changed = true
  }
  function preview() {
    render(motionDoc(doc, draft, index), canvas, { s: Math.min(780 / doc.width, 540 / doc.height) })
    const track = trackFor(id)
    const matrix = transforms(doc, draft, index)(id).matrix
    const p = matrix.transform([track.pivotX, track.pivotY])
    marker.hidden = id === 'camera'
    marker.style.left = (100 * p.x) / doc.width + '%'
    marker.style.top = (100 * p.y) / doc.height + '%'
    f.removeKey.disabled = !hasKey(draft, id, index)
    status.textContent = track.keys.length
      ? '키프레임  ' + track.keys.map((k) => k.index + 1).join(' · ')
      : index
        ? '처음 키를 추가하면 1프레임에 기본 자세가 함께 저장돼요.'
        : '다른 프레임에 키를 추가하면 중간 동작을 자동으로 만들어요.'
    form.querySelector('.primary').textContent = changed ? '변경 저장' : '키프레임 저장'
  }
  function load() {
    const track = trackFor(id)
    const state = sample(track, index)
    f.targetId.value = id
    form.querySelector('[data-motion-help]').textContent =
      id === 'camera'
        ? '화면 전체를 움직여요. 시작 칸에서 크기 100%를 저장한 뒤 끝 칸에서 130%를 저장하면 재생할 때 확대돼요.'
        : '레이어 전체를 함께 움직여요. 시작 칸에서 키를 저장한 뒤 끝 칸에서 미리보기를 끌고 다시 저장하세요. 셀 복제 없이 재생할 수 있어요.'
    for (const el of form.querySelectorAll('[data-layer]')) el.hidden = id === 'camera'
    f.pivot.hidden = id === 'camera'
    pivotMode(false)
    for (const k of Object.keys(rest)) if (k !== 'ease') f[k].value = state[k]
    timing.load(state.ease)
    for (const k of ['pivotX', 'pivotY']) f[k].value = track[k]
    const allowed = layers.filter((layer) => {
      for (let p = layer.id; p; p = findTrack(draft, p)?.parent) if (p === id) return false
      return true
    })
    f.parentId.innerHTML = option('', '없음') + allowed.map(layerOption).join('')
    if (track.parent && !allowed.some((l) => l.id === track.parent))
      f.parentId.insertAdjacentHTML('beforeend', option(track.parent, '삭제된 레이어'))
    f.parentId.value = track.parent ?? ''
    preview()
  }
  function edit() {
    if (!form.checkValidity()) return
    const state = {}
    for (const [k, v] of Object.entries(rest))
      state[k] = typeof v === 'number' ? f[k].valueAsNumber : f[k].value
    state.ease = timing.read()
    const track = setKey(trackFor(id), index, state)
    track.pivotX = f.pivotX.valueAsNumber
    track.pivotY = f.pivotY.valueAsNumber
    if (f.parentId.value) track.parent = f.parentId.value
    else delete track.parent
    put(track)
    preview()
  }
  f.targetId.onchange = () => {
    id = f.targetId.value
    load()
  }
  form.oninput = (e) => {
    if (['targetId', 'pose', 'poseName'].includes(e.target.name)) return
    if (e.target === f.color && !+f.tint.value) f.tint.value = 100
    edit()
  }
  f.neutral.onclick = () => {
    put(setKey(trackFor(id), index, rest))
    load()
  }
  f.removeKey.onclick = () => {
    const track = trackFor(id)
    put({ ...track, keys: track.keys.filter((k) => k.index !== index) })
    load()
  }
  function poses(selected = 0) {
    const list = draft.poses
    f.pose.innerHTML = list.map((p, i) => option(i, p.name)).join('') || option('', '저장한 포즈 없음')
    f.pose.selectedIndex = selected
    f.recall.disabled = f.forget.disabled = !list.length
  }
  f.poseName.onkeydown = (e) => {
    if (e.key !== 'Enter' || e.isComposing) return
    e.preventDefault()
    f.remember.click()
  }
  f.remember.onclick = () => {
    const name = f.poseName.value.trim()
    if (!name) return f.poseName.focus()
    const parts = layers.map(({ id }) => ({ id, state: sample(findTrack(draft, id), index) }))
    draft.poses.push({ name, parts })
    f.poseName.value = ''
    changed = true
    poses(draft.poses.length - 1)
    preview()
  }
  f.recall.onclick = () => {
    for (const part of draft.poses[f.pose.value].parts)
      if (layers.some((l) => l.id === part.id)) put(setKey(trackFor(part.id), index, part.state))
    load()
  }
  f.forget.onclick = () => {
    draft.poses.splice(+f.pose.value, 1)
    changed = true
    poses()
    preview()
  }
  function pivotMode(active) {
    f.pivot.setAttribute('aria-pressed', String(active))
    canvas.style.cursor = active ? 'crosshair' : 'grab'
    f.pivot.textContent = active ? '회전축 찍기' : '회전축 지정'
  }
  f.pivot.onclick = () => pivotMode(f.pivot.getAttribute('aria-pressed') === 'false')
  let drag
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return
    const rect = canvas.getBoundingClientRect()
    const track = trackFor(id)
    const parent = transforms(doc, draft, index)(track.parent).matrix
    const point = (e) =>
      parent.inverseTransform([
        ((e.clientX - rect.left) * doc.width) / rect.width,
        ((e.clientY - rect.top) * doc.height) / rect.height,
      ])
    const start = point(e)
    const x = +f.x.value,
      y = +f.y.value
    if (f.pivot.getAttribute('aria-pressed') === 'true') {
      f.pivotX.value = round(start.x - x)
      f.pivotY.value = round(start.y - y)
      pivotMode(false)
      return edit()
    }
    canvas.setPointerCapture(e.pointerId)
    drag = (e) => {
      const p = point(e)
      const sign = id === 'camera' ? -1 : 1
      f.x.value = round(x + sign * (p.x - start.x))
      f.y.value = round(y + sign * (p.y - start.y))
      edit()
    }
  }
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) drag?.(e)
  }
  canvas.onlostpointercapture = () => {
    drag = null
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    if (!changed) edit()
    if (!validMotion(draft, count)) {
      status.textContent = '관절 연결과 입력값을 확인해 주세요.'
      return
    }
    close()
    save(draft)
    notify?.('모션을 저장했어요.')
  }
  poses()
  load()
  modal.showModal()
}
