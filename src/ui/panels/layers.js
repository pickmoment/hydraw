import { icon } from '../icons.js'
import { mountLayerSheet } from './layer-sheet.js'
import { insertLayer } from '../../scene/model.js'
import { clippingBaseBelow, layerVisible, pruneGroups } from '../../scene/hierarchy.js'
import { escape as esc } from '../../shared/escape.js'
import {
  duplicateLayers,
  clippingBases,
  detachBrokenClips,
  deleteLayers,
  shiftLayers,
  translateLayers,
  translationWarning,
  mergeWarning,
  mergeDown,
} from './layer-operations.js'

const selections = new WeakMap()
function layerSelection(state) {
  let selection = selections.get(state)
  if (!selection || selection.docId !== state.doc.docId) {
    selection = { docId: state.doc.docId, ids: new Set() }
    selections.set(state, selection)
  }
  return selection.ids
}

function clearEditing({ state, input }) {
  state.selected = null
  state.mode = 'move'
  input.sketch.clear()
  input.fill.clear()
}

function changeLayers(context, reopen, fn, preserveBases = true) {
  const { state, input, commit, notify } = context
  if (state.curve) input.curve.finish()
  const previous = state.pin
  const bases = preserveBases && clippingBases(state.doc.layers)
  fn()
  if (bases && detachBrokenClips(state.doc.layers, bases))
    notify('기준 레이어가 바뀌어 클리핑을 해제했어요.')
  clearEditing(context)
  commit(previous)
  reopen()
}

export function bindLayerSheet(context, { reopen }) {
  mountLayerSheet(context, layerSelection(context.state), (fn) => changeLayers(context, reopen, fn))
  for (const field of context.panel.querySelectorAll('.layer-offset input')) {
    field.onfocus = () => field.select()
    field.onkeydown = (event) => {
      if (!['Enter', 'Escape'].includes(event.key)) return
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Enter') context.panel.querySelector('.layer-offset button').click()
      else {
        field.value = field.defaultValue
        field.blur()
      }
    }
  }
}

function moveControls(selected, change, notify, { advanced, cmd, $ }) {
  const warning = translationWarning(selected)
  const field = (axis, name) =>
    `<label><small>${axis}</small><input type="number" step="any" value="0"
       aria-label="${name} 이동 (px)" data-offset="${axis}" ${warning ? 'disabled' : ''}></label>`
  function apply() {
    const dx = $('[data-offset="X"]').valueAsNumber
    const dy = $('[data-offset="Y"]').valueAsNumber
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy))
      return notify('가로 또는 세로 이동 거리를 입력하세요.')
    change(() => translateLayers(selected, dx, dy))
  }
  return advanced(
    'layer-offset',
    '<small>' +
      (warning || '오른쪽(X)과 아래쪽(Y)이 + 방향이에요. 단위는 px입니다.') +
      '</small>' +
      '<div class="geometry">' +
      field('X', '가로') +
      field('Y', '세로') +
      '</div>' +
      cmd('이동 적용', apply, 'soft', '', !!warning),
    '선택 레이어 함께 이동',
  )
}

export function layersPanel(context, controls) {
  const { reopen, ico, cmd, row, rule, sel, range, checkbox, $ } = controls
  const { state: s, activeLayer, commit, input, rename, paint } = context
  const doc = s.doc
  const l = activeLayer()
  const ids = layerSelection(s)
  const selected = doc.layers.filter((entry) => ids.has(entry.id))
  if (selected.length !== ids.size) {
    ids.clear()
    for (const entry of selected) ids.add(entry.id)
  }
  const change = (fn) => changeLayers(context, reopen, fn)
  const ix = doc.layers.indexOf(l)
  const bases = clippingBases(doc.layers)
  const duplicate = (selection) =>
    change(() => {
      const copies = duplicateLayers(doc, selection)
      ids.clear()
      if (copies.length > 1) for (const copy of copies) ids.add(copy.id)
      s.pin = copies.at(-1).id
    })
  const bulk = selected.length > 0
  const targets = bulk ? ids : new Set([l.id])
  const moveButton = (dir) => {
    const next = shiftLayers(doc.layers, targets, dir)
    return ico(
      dir > 0 ? 'ArrowUp' : 'ArrowDown',
      (bulk ? '선택 레이어 ' : '') + (dir > 0 ? '위로' : '아래로'),
      () =>
        change(() => {
          doc.layers = next
        }),
      !next,
    )
  }
  const remove = ico(
    'Trash2',
    bulk ? '선택 레이어 삭제' : '레이어 삭제',
    () =>
      change(() => {
        deleteLayers(s, targets)
        ids.clear()
      }),
    targets.size === doc.layers.length || (bulk ? selected : [l]).some((o) => o.locked),
  )
  let body =
    '<div class="layer-list">' +
    [...doc.layers]
      .reverse()
      .map((o) => {
        const select = () => {
          if (s.curve) input.curve.finish()
          s.pin = o.id
          ids.clear()
          clearEditing(context)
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
          `<div class="layerRow ${l === o ? 'current' : ''} ${checked ? 'layer-checked' : ''}" data-layer-id="${key}" data-locked="${o.locked}">` +
          `<button type="button" class="layer-grip" aria-label="순서 변경 · ${name}" title="드래그해 순서 변경">${icon('GripVertical', 16)}</button>` +
          `<label class="layer-check" title="여러 레이어 선택">${check}</label>` +
          ico(
            o.visible ? 'Eye' : 'EyeOff',
            o.visible ? '숨기기' : '보이기',
            () => change(() => (o.visible = !o.visible)),
            false,
            'visible-' + o.id,
          ) +
          cmd(
            (o.clip
              ? `<b class="clip-indicator" title="클리핑 마스크 · ${esc(bases.get(o)?.name ?? '기준 없음')}">${icon('CornerDownRight', 14)}</b>`
              : '') +
              '<canvas aria-hidden="true"></canvas><span>' +
              name +
              (o.items.some((item) => item.workOnly) ? ' <small>· 작업용</small>' : '') +
              '</span>',
            select,
            'grow',
            '',
            false,
            l === o,
            'select-' + o.id,
          ) +
          ico(
            o.locked ? 'Lock' : 'LockOpen',
            o.locked ? '잠금 해제' : '레이어 잠금',
            () => change(() => (o.locked = !o.locked)),
            false,
            'lock-' + o.id,
          ) +
          '</div>'
        )
      })
      .join('') +
    '</div>'
  if (bulk) {
    const visible = selected.some((entry) => entry.visible)
    const locked = selected.every((entry) => entry.locked)
    body +=
      `<div class="layer-bulk"><span>${selected.length}개 선택</span><div class="row">` +
      ico(
        visible ? 'EyeOff' : 'Eye',
        visible ? '선택 레이어 숨기기' : '선택 레이어 보이기',
        () => change(() => selected.forEach((entry) => (entry.visible = !visible))),
        false,
        'bulk-visible',
      ) +
      ico(
        locked ? 'LockOpen' : 'Lock',
        locked ? '선택 레이어 잠금 해제' : '선택 레이어 잠금',
        () => change(() => selected.forEach((entry) => (entry.locked = !locked))),
        false,
        'bulk-lock',
      ) +
      ico('X', '레이어 선택 해제', () => {
        ids.clear()
        reopen()
      }) +
      '</div></div>' +
      row(
        moveButton(1) + moveButton(-1) + ico('Copy', '선택 레이어 복제', () => duplicate(ids)) + remove,
      )
    if (selected.length > 1) body += moveControls(selected, change, context.notify, controls)
    return body
  }
  const photos = l.items.filter((item) => item.raster && !item.wash)
  if (photos.length) {
    const workOnly = photos.every((photo) => photo.workOnly)
    body +=
      cmd(
        '사진을 작업용으로만 보기',
        () =>
          change(() => {
            for (const photo of photos) {
              if (workOnly) delete photo.workOnly
              else photo.workOnly = true
            }
          }),
        workOnly ? 'active' : 'soft',
        '',
        false,
        workOnly,
        'photo-work-only',
      ) + '<small>작업용 사진은 Hydraw 파일에 포함되고 PNG·SVG와 과정 영상에서 빠져요.</small>'
  }
  body += row(
    ico('Plus', '새 레이어', () =>
      change(() => {
        s.pin = insertLayer(doc, l).id
      }),
    ) +
      ico('Pencil', '이름 변경', () => rename(l)) +
      ico('Copy', '레이어 복제', () => duplicate(targets)) +
      moveButton(1) +
      moveButton(-1) +
      remove,
  )
  const warning = s.animation
    ? '애니메이션에서는 레이어를 개별 편집하세요.'
    : mergeWarning(doc.layers, ix)
  body += row(
    cmd(
      '아래와 합치기',
      () =>
        change(() => {
          const error = mergeDown(s)
          if (error) context.notify(error)
        }),
      'soft grow layer-merge',
      '아래 레이어와 합치기',
      !!warning,
    ) +
      cmd(
        '비우기',
        () =>
          change(() => {
            l.items = []
            delete l.dividers
            delete l.parts
            pruneGroups(doc)
          }),
        'soft danger grow layer-clear',
        '레이어 비우기',
        l.locked || (!l.items.length && !l.dividers?.length),
      ),
  )
  const hint = (reason) => {
    if (ix === 0) return ''
    if (reason) return '합치기 · ' + reason
    if (!l.clip) return ''
    return doc.layers[ix - 1].clip
      ? '합친 뒤에도 같은 밑색을 참조해요.'
      : '밑색 밖은 잘려요. 잘린 펜 선과 글자는 윤곽 도형으로 바뀝니다.'
  }
  body += '<small class="merge-hint">' + hint(warning) + '</small>'
  function updateMerge() {
    const reason = s.animation ? warning : mergeWarning(doc.layers, ix)
    $('.layer-merge').disabled = !!reason
    $('.merge-hint').textContent = hint(reason)
  }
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
        updateMerge()
        commit()
      },
    ) +
    '</label>' +
    range(
      '레이어 불투명도',
      l.opacity * 100,
      (v) => {
        if (!v && s.curve) input.curve.finish(false, false)
        l.opacity = v / 100
        updateMerge()
        if (!v) clearEditing(context)
        input.overlay()
        paint()
      },
      0,
      100,
      '%',
      commit,
    )
  const base = clippingBaseBelow(doc.layers, ix)
  const maskTitle = '아래 레이어 영역에만 그리기'
  const status = !base
    ? '아래에 기준 레이어가 필요해요.'
    : `기준 · ${esc(base.name)}` +
      (!layerVisible(base) ? ' (숨김)' : !base.items.length ? ' (그림 없음)' : '')
  body +=
    '<div class="layer-mask">' +
    cmd(
      icon('CornerDownRight', 16) + maskTitle + icon(l.clip ? 'Check' : 'Minus', 15),
      () => changeLayers(context, reopen, () => (l.clip = !l.clip), false),
      l.clip ? 'active' : 'soft',
      maskTitle,
      !base && !l.clip,
      !!l.clip,
    ) +
    '<small>클리핑 마스크 · ' +
    status +
    '</small></div>'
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
