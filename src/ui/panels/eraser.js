import { icon } from '../icons.js'
import { edgeScale, hardEdge } from '../../effects/edges.js'
import { geometry } from '../../scene/geometry.js'
import { matrix } from '../../scene/model.js'
import { nodeEdit, scaleNodes } from '../../scene/node-edit.js'
import { removeCut, setCutEdge } from '../../scene/source.js'
import { nodeOptions } from './nodes.js'

function eraserEdgeSettings({ range, $ }, edge, limit, update, end) {
  const detail = () => {
    const percent = Math.round(edge.remaining * 100)
    if (percent === 100) return '원래 그림이 그대로 남아요.'
    if (!edge.fade) return `경계 안쪽 전체에 원래 농도의 ${percent}%가 남아요.`
    return `경계에서 안쪽 ${Math.round(edge.fade)}px까지 원래 농도의 100%에서 ${percent}%로 고르게 줄어들어요.`
  }
  const change = (values) => {
    edge = { ...edge, ...values }
    update(edge)
    $('[data-erase-detail]').textContent = detail()
  }
  return (
    '<h3>경계 선명도</h3>' +
    range('경계 범위', edge.fade, (fade) => change({ fade }), 0, limit, 'px', end) +
    range(
      '최종 불투명도',
      edge.remaining * 100,
      (v) => change({ remaining: v / 100 }),
      0,
      100,
      '%',
      end,
    ) +
    `<p class="small" data-erase-detail>${detail()}</p>`
  )
}

export function cutOptions(item, context, controls) {
  const { state: s, input, paint, commit } = context
  const { cmd, sel, range, reopen, $ } = controls
  const edit = nodeEdit(s, item)
  const { x, y, w, h } = geometry({ d: edit.d }).inkBounds
  const { a, b, c, d } = matrix(item)
  const scale = edgeScale(item)
  const edge = item.cutEdges?.[s.cutIndex] ?? hardEdge
  const fade = edge.fade * scale
  const edgeOptions = eraserEdgeSettings(
    controls,
    { ...edge, fade },
    Math.max(1, Math.ceil(fade), Math.round((Math.min(w, h) * scale) / 2)),
    (next) => {
      setCutEdge(item, s.cutIndex, { ...next, fade: next.fade / scale })
      paint()
      input.overlay()
    },
    commit,
  )

  function size(label, axis, origin, extent) {
    if (extent <= 0) return ''
    return range(
      label,
      Math.max(1, extent),
      (next) => {
        if (!scaleNodes(edit, next / extent, { [axis]: origin })) return
        extent = next
        paint()
        input.overlay()
      },
      1,
      Math.max(480, Math.ceil(extent * 2)),
      ' px',
      () => {
        const slider = `input[aria-label="${label}"]`
        const focused = $(slider)?.matches(':focus')
        commit()
        reopen()
        if (focused) $(slider)?.focus({ preventScroll: true })
      },
    )
  }

  const done = cmd(
    '지운 영역 편집 완료',
    () => {
      s.mode = 'move'
      input.overlay()
      reopen()
    },
    'soft',
  )
  const cuts = Object.fromEntries(item.cuts.map((_, index) => [index, `지우개 획 ${index + 1}`]))
  const remove = cmd(
    icon('Trash2', 16) + '지운 영역 삭제',
    () => {
      removeCut(item, s.cutIndex)
      s.nodeEdit = null
      s.picking = false
      s.cutIndex = Math.min(s.cutIndex, (item.cuts?.length ?? 1) - 1)
      if (!item.cuts) s.mode = 'move'
      commit()
      reopen()
      context.notify('선택한 지우개 획을 삭제했어요.')
    },
    'soft danger',
  )
  return (
    done +
    sel('지우개 획 선택', cuts, String(s.cutIndex), (v) => {
      s.cutIndex = Number(v)
      s.picking = false
      input.overlay()
      reopen()
    }) +
    remove +
    edgeOptions +
    size('지운 영역 너비', 'x', x + w / 2, w * Math.hypot(a, b)) +
    size('지운 영역 높이', 'y', y + h / 2, h * Math.hypot(c, d)) +
    nodeOptions(item, context, controls)
  )
}

export function eraserSettings(context, controls) {
  const { state: s, dock } = context
  const { range, segment, note, $, setRange } = controls
  const limit = () => Math.max(1, Math.floor(s.eraser / 2))
  const partial = s.eraseMode === 'stroke'
  const modes = segment({ stroke: '부분 지우기', object: '도형 지우기' }, s.eraseMode, (k) => {
    s.eraseMode = k
    context.input.overlay()
  })
  if (!partial) return modes + note('누르거나 드래그해서 닿은 도형을 통째로 지워요.')
  return (
    modes +
    range(
      '굵기',
      s.eraser,
      (v) => {
        s.eraser = v
        context.input.updateDrawingCursor()
        const fade = Math.min(s.eraserEdge.fade, limit())
        const slider = $('input[aria-label="경계 범위"]')
        slider.max = $('input[aria-label="경계 범위 값"]').max = limit()
        setRange(slider, fade, fade !== s.eraserEdge.fade)
        dock()
      },
      1,
      180,
      ' px',
    ) +
    eraserEdgeSettings(controls, s.eraserEdge, limit(), (edge) => (s.eraserEdge = edge)) +
    note('현재 레이어만 지워요. 부분 지우기로 지운 자리는 도형을 옮겨도 그대로 유지돼요.')
  )
}
