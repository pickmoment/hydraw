import { icon } from '../icons.js'
import { layer, drawItem } from '../../scene/index.js'
import { pruneGroups } from '../../scene/hierarchy.js'
import { escape as esc } from '../../shared/escape.js'
import { duplicateLayers, moveLayer } from './layer-operations.js'
import { pendingImages } from '../../scene/raster.js'

const selections = new WeakMap()
function layerSelection(state) {
  let selection = selections.get(state)
  if (!selection || selection.docId !== state.doc.docId) {
    selection = { docId: state.doc.docId, ids: new Set() }
    selections.set(state, selection)
  }
  return selection.ids
}

function addLayer(state, active) {
  const { layers } = state.doc
  const next = layer('레이어 ' + (layers.length + 1))
  layers.splice(layers.indexOf(active) + 1, 0, next)
  state.pin = next.id
  state.selected = null
}

export function layersPanel(
  { state: s, activeLayer, commit, input, rename, paint },
  { segment, reopen, ico, cmd, row, rule, sel, range, checkbox, $ },
) {
  const doc = s.doc
  const l = activeLayer()
  const ids = layerSelection(s)
  const selected = doc.layers.filter((entry) => ids.has(entry.id))
  if (selected.length !== ids.size) {
    ids.clear()
    for (const entry of selected) ids.add(entry.id)
  }
  const change = (fn) => {
    fn()
    s.selected = null
    commit()
    reopen()
  }
  const ix = doc.layers.indexOf(l)
  const duplicate = (selection) =>
    change(() => {
      const copies = duplicateLayers(doc, selection)
      ids.clear()
      if (copies.length > 1) for (const copy of copies) ids.add(copy.id)
      s.pin = copies.at(-1).id
    })
  const move = (dir) =>
    change(() => {
      doc.layers.splice(ix, 1)
      doc.layers.splice(ix + dir, 0, l)
    })
  let body = segment({ auto: '자동 레이어', manual: '직접 선택' }, s.pin ? 'manual' : 'auto', (k) => {
    s.pin = k === 'manual' ? l.id : null
    s.selected = null
    input.overlay()
  })
  body +=
    '<div class="layer-list">' +
    [...doc.layers]
      .reverse()
      .map((o) => {
        const select = () => {
          s.pin = o.id
          s.selected = null
          input.overlay()
          reopen()
        }
        const name = esc(o.name)
        const key = esc(o.id)
        const checked = ids.has(o.id)
        const check = checkbox(
          checked,
          (value) => {
            if (value) ids.add(o.id)
            else ids.delete(o.id)
            reopen()
            $(`[data-layer-id="${CSS.escape(o.id)}"] input`)?.focus({ preventScroll: true })
          },
          false,
          `${o.name} 선택`,
        )
        return (
          `<div class="layerRow ${l === o ? 'current' : ''} ${checked ? 'layer-checked' : ''}" data-layer-id="${key}">` +
          `<button type="button" class="layer-grip" aria-label="순서 변경 · ${name}" title="드래그해 순서 변경">${icon('GripVertical', 16)}</button>` +
          `<label class="layer-check" title="여러 레이어 선택">${check}</label>` +
          ico(o.visible ? 'Eye' : 'EyeOff', o.visible ? '숨기기' : '보이기', () =>
            change(() => (o.visible = !o.visible)),
          ) +
          cmd(
            '<canvas aria-hidden="true"></canvas><span>' + name + '</span>',
            select,
            'grow',
            '',
            false,
            l === o,
          ) +
          ico(o.locked ? 'Lock' : 'LockOpen', o.locked ? '잠금 해제' : '레이어 잠금', () =>
            change(() => (o.locked = !o.locked)),
          ) +
          '</div>'
        )
      })
      .join('') +
    '</div>'
  if (selected.length) {
    const visible = selected.some((entry) => entry.visible)
    const locked = selected.every((entry) => entry.locked)
    body +=
      `<div class="layer-bulk"><span>${selected.length}개 선택</span><div class="row">` +
      ico(visible ? 'EyeOff' : 'Eye', visible ? '선택 레이어 숨기기' : '선택 레이어 보이기', () =>
        change(() => selected.forEach((entry) => (entry.visible = !visible))),
      ) +
      ico(locked ? 'LockOpen' : 'Lock', locked ? '선택 레이어 잠금 해제' : '선택 레이어 잠금', () =>
        change(() => selected.forEach((entry) => (entry.locked = !locked))),
      ) +
      ico('Copy', '선택 레이어 복제', () => duplicate(ids)) +
      ico('X', '레이어 선택 해제', () => {
        ids.clear()
        reopen()
      }) +
      '</div></div>'
  }
  body += row(
    ico('Plus', '새 레이어', () => change(() => addLayer(s, l))) +
      ico('Pencil', '이름 변경', () => rename(l)) +
      ico('Copy', '레이어 복제', () => duplicate(new Set([l.id]))) +
      ico('ArrowUp', '위로', () => move(1), ix === doc.layers.length - 1) +
      ico('ArrowDown', '아래로', () => move(-1), ix === 0) +
      ico(
        'Trash2',
        '레이어 삭제',
        () =>
          change(() => {
            doc.layers.splice(ix, 1)
            pruneGroups(doc)
            s.pin = null
          }),
        doc.layers.length === 1,
      ),
  )
  body +=
    rule +
    '<label class="line layer-blend"><span>혼합 모드</span>' +
    sel(
      '혼합 모드',
      {
        normal: '일반',
        multiply: '곱하기',
        overlay: '오버레이',
        screen: '스크린',
        darken: '어둡게',
        lighten: '밝게',
      },
      l.blend,
      (k) => {
        l.blend = k
        commit()
      },
    ) +
    '</label>' +
    range(
      '레이어 불투명도',
      l.opacity * 100,
      (v) => {
        l.opacity = v / 100
        paint()
      },
      0,
      100,
      '%',
      commit,
    )
  body += cmd(
    icon('Layers', 16) + '아래 레이어에 클리핑' + (l.clip ? ' · 켬' : ''),
    () => change(() => (l.clip = !l.clip)),
    l.clip ? 'active' : 'soft',
    '아래 레이어에 클리핑',
    !ix && !l.clip,
  )
  body += cmd(
    '배경색 적용 ' + esc(s.color),
    () => {
      doc.bg = s.color
      commit()
      reopen()
    },
    'soft layer-background',
  )
  return body
}

function bindLayersPanel({ panel, state, commit, getFrame }, { reopen }) {
  drawLayerPreviews(panel, state.doc, getFrame())
  const list = panel.querySelector('.layer-list')
  const doc = state.doc
  let drag

  const move = (source, target, above) => {
    if (!moveLayer(doc.layers, source.dataset.layerId, target.dataset.layerId, above)) return
    state.selected = null
    commit()
    reopen()
  }
  list.onkeydown = (event) => {
    if (!event.target.closest('.layer-grip, .grow') || !['ArrowUp', 'ArrowDown'].includes(event.key))
      return
    const source = event.target.closest('.layerRow')
    const above = event.key === 'ArrowUp'
    const target = above ? source.previousElementSibling : source.nextElementSibling
    event.preventDefault()
    event.stopPropagation()
    if (!target) return
    if (event.target.closest('.grow')) {
      target.querySelector('.grow').focus()
      return
    }
    move(source, target, above)
    panel.querySelector(`[data-layer-id="${CSS.escape(source.dataset.layerId)}"] .layer-grip`)?.focus()
  }
  list.onpointerdown = (event) => {
    const grip = event.target.closest('.layer-grip')
    if (!grip || event.button !== 0 || drag) return
    drag = { id: event.pointerId, source: grip.closest('.layerRow'), start: event.clientY }
    list.setPointerCapture(event.pointerId)
  }
  function dropTarget(x, y) {
    drag.target?.classList.remove('layer-drop-above', 'layer-drop-below')
    const target = document.elementFromPoint(x, y)?.closest('.layerRow')
    drag.target = target && list.contains(target) && target !== drag.source ? target : null
    if (!drag.target) return
    const { top, height } = target.getBoundingClientRect()
    drag.above = y < top + height / 2
    target.classList.add(drag.above ? 'layer-drop-above' : 'layer-drop-below')
  }
  function scrollDrag() {
    if (!list.isConnected) return
    const { top, bottom } = panel.getBoundingClientRect()
    const { x, y } = drag
    if (y >= top && y <= bottom) {
      const before = panel.scrollTop
      if (y - top < 24) panel.scrollTop -= 7
      else if (bottom - y < 24) panel.scrollTop += 7
      if (panel.scrollTop !== before) dropTarget(x, y)
    }
    drag.frame = requestAnimationFrame(scrollDrag)
  }
  list.onpointermove = (event) => {
    if (drag?.id !== event.pointerId) return
    if (!drag.frame && Math.abs(event.clientY - drag.start) < 4) return
    drag.x = event.clientX
    drag.y = event.clientY
    if (!drag.frame) {
      drag.source.classList.add('layer-dragging')
      drag.frame = requestAnimationFrame(scrollDrag)
    }
    dropTarget(drag.x, drag.y)
  }
  const finish = (event) => {
    if (drag?.id !== event.pointerId) return
    const { source, target, above, frame } = drag
    cancelAnimationFrame(frame)
    drag = null
    source.classList.remove('layer-dragging')
    target?.classList.remove('layer-drop-above', 'layer-drop-below')
    if (target && event.type === 'pointerup') move(source, target, above)
  }
  list.onpointerup = list.onpointercancel = list.onlostpointercapture = finish
}

export function bindLayerSheet(context, controls) {
  const { panel, close, activeLayer, state } = context
  bindLayersPanel(context, controls)
  const heading = panel.querySelector('.heading')
  const toggle = heading.querySelector('.sheet-toggle')
  const current = panel.querySelector('.layerRow.current')
  const layer = activeLayer()
  heading.querySelector('h2').textContent = '레이어 ' + state.doc.layers.length + ' · ' + layer.name
  function reveal() {
    requestAnimationFrame(() => {
      if (current.isConnected) current.scrollIntoView({ block: 'nearest' })
    })
  }
  function resize(full) {
    panel.dataset.sheet = full ? 'full' : 'half'
    toggle.title = full ? '레이어 패널 줄이기' : '레이어 패널 전체 펼치기'
    toggle.setAttribute('aria-label', toggle.title)
    toggle.setAttribute('aria-expanded', full)
    toggle.innerHTML = icon(full ? 'Minimize2' : 'Maximize2', 17)
  }
  resize(panel.dataset.sheet === 'full')
  if (panel.dataset.currentLayer !== layer.id) reveal()
  panel.dataset.currentLayer = layer.id
  toggle.onclick = () => {
    resize(panel.dataset.sheet !== 'full')
    reveal()
  }
  let drag
  heading.onpointerdown = (e) => {
    if (toggle.offsetWidth === 0 || e.button !== 0 || e.target.closest('button') || drag) return
    drag = { id: e.pointerId, y: e.clientY }
    heading.setPointerCapture(e.pointerId)
  }
  heading.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return
    panel.style.translate = '0 ' + Math.max(0, e.clientY - drag.y) + 'px'
  }
  heading.onpointerup =
    heading.onlostpointercapture =
    heading.onpointercancel =
      (e) => {
        if (drag?.id !== e.pointerId) return
        panel.style.translate = ''
        const distance = e.clientY - drag.y
        drag = null
        if (e.type !== 'pointerup') return
        if (distance > 48) close()
        else if (distance < -32) {
          resize(true)
          reveal()
        }
      }
}

const previews = new WeakMap()
export function drawLayerPreviews(panel, doc, frame) {
  const board = JSON.stringify(frame.board)
  panel.querySelectorAll('.layerRow canvas').forEach((c, j) => {
    const index = doc.layers.length - 1 - j
    const items = doc.layers[index].items
    const before = previews.get(c)
    const next = frame.layers[index]
    if (
      before &&
      before.width === frame.width &&
      before.height === frame.height &&
      before.board === board &&
      before.layer.id === next.id &&
      before.layer.items.length === next.items.length &&
      before.layer.items.every((id, i) => id === next.items[i])
    )
      return
    previews.set(c, { width: frame.width, height: frame.height, board, layer: next })
    c.width = 120
    c.height = 90
    const ctx = c.getContext('2d')
    const s = Math.min(c.width / doc.width, c.height / doc.height)
    ctx.translate((c.width - doc.width * s) / 2, (c.height - doc.height * s) / 2)
    ctx.scale(s, s)
    ctx.beginPath()
    ctx.rect(0, 0, doc.width, doc.height)
    ctx.clip()
    const paint = () => {
      ctx.clearRect(0, 0, doc.width, doc.height)
      for (const item of items) drawItem(ctx, item, doc.board)
    }
    paint()
    const waiting = pendingImages(items)
    if (waiting.length)
      Promise.all(waiting).then(() => {
        if (c.isConnected) paint()
      })
  })
}
