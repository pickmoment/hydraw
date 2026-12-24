import { icon } from '../icons.js'
import { refresh, bounds, values, matrix, id } from '../../scene/index.js'
import { touchSettings } from './touch.js'
import { edgeSettings, fillSettings } from './fill.js'
import { textSettings, textTransform } from './text.js'
import {
  canBake,
  pathPieces,
  replaceObject,
  previewNodeReduction,
  reduceSelectedNodes,
} from '../../scene/path-operations.js'
import { sourceKind, isPen, removeCut, setCutEdge } from '../../scene/source.js'
import { geometry } from '../../scene/geometry.js'
import { edgeScale, hardEdge } from '../../effects/edges.js'
import { colored } from '../../scene/object.js'
import { penSettings } from './pen.js'
import { primitiveSettings } from './primitives.js'
import { orderDirections, selectionCount, selectedItems } from '../../scene/selection.js'
import { canGradient } from './color.js'
import { nodeEdit, deletionLimit, hasHandles, scaleNodes, setNodeType } from '../../scene/node-edit.js'

export function symmetryPanel(
  { state: s, input, close, notify },
  { segment, range, note, cmd, row, reopen, $ },
) {
  let body = segment({ off: '끔', on: '켬' }, s.sym ? 'on' : 'off', (k) => {
    s.sym = k === 'on'
    input.overlay()
  })
  if (!s.sym) return body + note('중심과 각도를 정해 한 번에 여러 방향으로 그립니다.')
  const detail = () =>
    s.rays === 2
      ? '점선을 기준으로 반사합니다. 십자 표시를 끌어 중심을 옮기세요.'
      : '중심 둘레에 같은 간격으로 복제합니다. 각도는 안내선 방향을 바꿉니다.'
  body += range(
    '분할 수',
    s.rays,
    (v) => {
      s.rays = v
      $('.stack .small').textContent = detail()
      input.overlay()
    },
    2,
    16,
    '개',
  )
  body += range(
    '회전 각도',
    s.symAngle,
    (v) => {
      s.symAngle = v
      input.overlay()
    },
    0,
    180,
    '°',
  )
  body += row(
    [0, 45, 90, 135]
      .map((angle) =>
        cmd(
          angle + '°',
          () => {
            s.symAngle = angle
            reopen()
          },
          'soft grow',
        ),
      )
      .join(''),
  )
  body +=
    row(
      cmd(
        '기준점 지정',
        () => {
          s.hand = false
          s.picking = 'origin'
          close()
          notify('캔버스에서 대칭 기준점을 누르세요.')
        },
        'soft grow',
      ) +
        cmd(
          '가운데로',
          () => {
            s.symOrigin = null
            input.overlay()
          },
          'soft grow',
        ),
    ) + note(detail())
  return body
}

export function toolPanel(context, controls) {
  switch (context.state.tool) {
    case 'pen':
    case 'eraser':
      return strokeSettings(context, controls)
    case 'blob':
      return (
        (context.state.primitive ? '' : blobSettings(context, controls)) +
        primitiveSettings(context, controls)
      )
    case 'fill':
      return fillSettings(context, controls)
    case 'touch':
      return touchSettings(context, controls)
    case 'text':
      return textSettings(context, controls)
    default:
      const item = context.selected()
      const { state: s, input } = context
      if (s.selectedDivider) return dividerOptions(item, context, controls)
      if (s.mode === 'cuts' && item?.cuts?.length)
        return cutOptions(item, context, controls) + reduceOptions(item, context, controls)
      const editCut =
        item?.cuts?.length && s.mode === 'move'
          ? controls.cmd(
              '지운 영역 편집',
              () => {
                s.mode = 'cuts'
                s.cutIndex = item.cuts.length - 1
                input.overlay()
                controls.reopen()
              },
              'soft',
            )
          : ''
      const commands = s.mode === 'move' ? selectionCommands(context, controls) : ''
      if (item?.text) return orderControls(s) + editCut + textTransform(context, controls) + commands
      const settings = transformSettings(context, controls) + commands
      if ((item && s.mode === 'nodes') || s.ids.size > 1)
        return settings + reduceOptions(item, context, controls)
      return (
        editCut + settings + (item && s.mode === 'move' ? shapeActions(item, context, controls) : '')
      )
  }
}

export function orderControls(s, items = selectedItems(s)) {
  if (!items.length) return ''
  const { forward, backward } = orderDirections(s.doc, items)
  const button = (direction, symbol, label, shortcut, enabled) =>
    `<button class="soft" data-action="order:${direction}" title="${label} (${shortcut})" ${enabled ? '' : 'disabled'}>${icon(symbol, 15)}${label}</button>`
  return (
    '<section class="order-controls" aria-label="겹침 순서"><div class="line"><h3>겹침 순서</h3><small>같은 레이어 안에서</small></div>' +
    button('front', 'BringToFront', '맨 앞으로', 'Ctrl+Shift+]', forward) +
    button('forward', 'ArrowUp', '한 단계 앞으로', 'Ctrl+]', forward) +
    button('back', 'SendToBack', '맨 뒤로', 'Ctrl+Shift+[', backward) +
    button('backward', 'ArrowDown', '한 단계 뒤로', 'Ctrl+[', backward) +
    '</section>'
  )
}

function selectionCommands({ state: s, open }, { row, cmd }) {
  const copy = '<button class="soft grow" data-action="copy" title="복사 (Ctrl+C)">복사</button>'
  const paste = `<button class="soft grow" data-action="paste" title="붙여넣기 (Ctrl+V)" ${s.clipboard ? '' : 'disabled'}>붙여넣기</button>`
  if (!s.ids.size) return s.clipboard ? paste : ''
  const gradient = selectedItems(s).some(canGradient)
    ? cmd('그라데이션', () => open('color'), 'soft grow')
    : ''
  return row(copy + paste + gradient)
}

function alignmentOptions(s) {
  const count = selectionCount(s)
  if (count < 2) return ''
  const button = (action, label, disabled = false) =>
    `<button data-action="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`
  return (
    '<h3>선택 영역에 정렬</h3><div class="pen-kinds">' +
    button('align:left', '왼쪽') +
    button('align:center', '가로 중앙') +
    button('align:right', '오른쪽') +
    button('align:top', '위쪽') +
    button('align:middle', '세로 중앙') +
    button('align:bottom', '아래쪽') +
    '</div><div class="segment">' +
    button('distribute:x', '가로 간격 균등', count < 3) +
    button('distribute:y', '세로 간격 균등', count < 3) +
    '</div>'
  )
}

function reduceOptions(item, { state, commit, notify }, { cmd, range, note, rule, reopen, $ }) {
  const describe = ({ before, after }) =>
    after < before ? `${before}개 → ${after}개` : before ? `현재 ${before}개` : '적용할 경로 없음'
  const help = ({ before, after }) => {
    if (!before) return '단순화할 수 있는 벡터 경로를 선택하세요.'
    if (before === after) return '현재 강도에서는 더 줄일 수 있는 노드가 없습니다.'
    if (state.mode === 'cuts') return '선택한 지우개 획의 경계를 단순화합니다.'
    if (item?.balls) return '적용하면 일반 경로로 바뀝니다. 실행 취소로 복원할 수 있습니다.'
    return '현재 경로에 적용됩니다. 강도가 높을수록 모양이 더 달라질 수 있습니다.'
  }
  const plan = previewNodeReduction(state)
  let frame
  function changeStrength(value) {
    state.simplify = value
    if (frame) return
    const section = $('[data-simplify]')
    frame = requestAnimationFrame(() => {
      frame = null
      if (!section.isConnected) return
      const next = previewNodeReduction(state)
      section.querySelector('[data-simplify-count]').textContent = describe(next)
      section.querySelector('button').disabled = next.before === next.after
      section.querySelector('.small').textContent = help(next)
    })
  }
  const apply = () => {
    const { before, after } = reduceSelectedNodes(state)
    if (before === after) return notify('현재 강도에서 더 줄일 수 있는 노드가 없습니다.')
    const keepFocus = $('[data-simplify] button').matches(':focus-visible')
    commit()
    reopen()
    if (keepFocus) ($('[data-simplify] button:enabled') ?? $('[data-simplify] input'))?.focus()
    notify(`노드 ${before}개 → ${after}개`)
  }
  return (
    rule +
    `<section class="stack" data-simplify><div class="line"><h3>곡선 단순화</h3><output data-simplify-count>${describe(plan)}</output></div>` +
    range('단순화 강도', state.simplify, changeStrength, 1, 100) +
    cmd('노드 줄이기', apply, 'primary', '', plan.before === plan.after) +
    note(help(plan)) +
    '</section>'
  )
}

function dividerOptions(item, context, controls) {
  const { state: s, input } = context
  const { segment, note, row } = controls
  return (
    `<h3>밑그림 선 ${item.index + 1}</h3>` +
    segment({ move: '이동', nodes: '노드 편집' }, s.mode, (mode) => {
      s.mode = mode
      s.picking = false
      input.overlay()
    }) +
    note(
      s.mode === 'move'
        ? '점선을 끌어 이동하고 모서리로 크기, 위쪽 점으로 회전을 조절하세요.'
        : '점선을 끌면 선 전체가 이동해요. 노드를 끌어 모양을 바꿔도 이미 칠한 면은 유지됩니다.',
    ) +
    row(
      '<button class="soft grow" data-action="duplicate">' +
        icon('Copy', 16) +
        '복제</button>' +
        '<button class="soft danger grow" data-action="removeDivider">' +
        icon('Trash2', 16) +
        '밑그림 선 삭제</button>',
    ) +
    (s.mode === 'nodes'
      ? nodeOptions(item, context, controls) + reduceOptions(item, context, controls)
      : '')
  )
}

function nodeEdgeOptions(item, { paint, commit }, controls) {
  const scale = edgeScale(item)
  const stroke = !colored(item.fill) && colored(item.stroke)
  return edgeSettings(
    controls,
    (item.fade ?? 0) * scale,
    item.edgeAlpha ?? 0,
    (key, v) => {
      if (v) item[key] = key === 'fade' ? v / scale : v
      else delete item[key]
      paint()
    },
    commit,
    stroke ? Math.floor((item.width * scale) / 2) : undefined,
  )
}

function nodeOptions(i, context, controls) {
  const { note, checkbox, reopen, cmd, row, sel } = controls
  const { state: s, input, close, notify, commit } = context
  const edit = nodeEdit(s, i)
  const editingCut = edit.cutIndex !== undefined
  const count = edit.selected.size
  const min = count && deletionLimit(edit)
  const adding = s.picking === 'node'
  const help = adding
    ? '점을 추가할 선을 누르세요. Esc로 취소합니다.'
    : min
      ? min === 3
        ? '닫힌 윤곽은 노드를 3개 이상 남겨야 합니다.'
        : '열린 선은 노드를 2개 이상 남겨야 합니다.'
      : count
        ? '드래그나 방향키로 옮기고 Delete로 지웁니다.'
        : 'Shift로 여러 점을 선택하고, 선을 더블클릭해 점을 추가하세요.'
  const add = cmd(
    icon('Plus', 16) + (adding ? '추가 취소' : '노드 추가'),
    () => {
      s.hand = false
      s.picking = adding ? false : 'node'
      close()
      input.overlay()
      notify(s.picking ? '노드를 추가할 선을 누르세요.' : '')
    },
    (adding ? 'active' : 'soft') + ' grow',
  )
  const canStraighten = [...edit.selected].some(hasHandles)
  const canCurve = edit.contours.some(
    ({ nodes }) =>
      nodes.length > 1 && nodes.some((node) => edit.selected.has(node) && !hasHandles(node)),
  )
  function changeType(curved) {
    if (!setNodeType(edit, curved)) return
    commit()
    reopen()
  }
  const resize = (action, label, symbol, key) =>
    `<button class="soft grow" data-action="scaleNodes:${action}" title="${label} (${key})" ${adding ? 'disabled' : ''}>${icon(symbol, 15)}${label}</button>`
  return (
    '<div class="line node-scale"><h3>전체 노드 크기</h3>' +
    sel(
      '노드 크기 조절 간격',
      { '0.1%': '0.1%씩', '1%': '1%씩', '5%': '5%씩' },
      s.nodeScaleStep + '%',
      (v) => {
        s.nodeScaleStep = parseFloat(v)
      },
    ) +
    '</div>' +
    row(resize('shrink', '좁히기', 'Minus', '[') + resize('grow', '넓히기', 'Plus', ']')) +
    (editingCut || s.selectedDivider ? '' : nodeEdgeOptions(i, context, controls)) +
    '<div class="line"><h3>선택한 노드</h3><output>' +
    count +
    '개</output></div>' +
    row(
      add +
        '<button class="soft danger grow" data-action="delete" ' +
        (!count || min || adding ? 'disabled' : '') +
        '>' +
        icon('Trash2', 16) +
        '노드 삭제</button>',
    ) +
    row(
      cmd('직선 노드', () => changeType(false), 'soft grow', '', adding || !canStraighten) +
        cmd('곡선 노드', () => changeType(true), 'soft grow', '', adding || !canCurve),
    ) +
    '<label class="row">' +
    checkbox(s.allHandles, (v) => {
      s.allHandles = v
      input.overlay()
      reopen()
    }) +
    '모든 손잡이 표시</label>' +
    note(
      help +
        (editingCut
          ? ''
          : i.balls
            ? ' 노드를 수정하면 일반 경로로 바뀝니다.'
            : isPen(i)
              ? ' 중심선을 수정해도 펜 속성은 유지됩니다.'
              : ''),
    ) +
    (!editingCut && isPen(i) && canBake(i)
      ? cmd(
          '선을 면으로 변환',
          () => applyShape(i, context, reopen, { editNodes: true }),
          'soft',
          '',
          adding,
        )
      : '')
  )
}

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

function cutOptions(item, context, controls) {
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

function ballOptions(i, { state: s, paint, commit, input }, { sel, range, note, reopen }) {
  const b = s.ball
  const options = { '': '덩어리 선택' }
  const shapes = { circle: '원', drop: '물방울', square: '사각형' }
  i.balls.forEach(
    (ball, j) =>
      (options['b' + j] =
        j + 1 + ' · ' + (shapes[ball.shape] ?? '원') + (ball.subtract ? ' · 깎기' : '')),
  )
  let html = sel('덩어리 선택', options, b ? 'b' + i.balls.indexOf(b) : '', (v) => {
    s.ball = v ? i.balls[Number(v.slice(1))] : null
    input.overlay()
    reopen()
  })
  if (!b || !i.balls.includes(b))
    return html + note('도형 안을 누르거나 목록에서 조절할 덩어리를 고르세요.')
  const size = (label, key, r) =>
    range(
      label,
      r * 2,
      (v) => {
        if (key === 'r') b.ry ??= b.r
        b[key] = v / 2
        refresh(i)
        paint()
        input.overlay()
      },
      4,
      Math.max(480, Math.ceil((r * 2) / 100) * 100),
      ' px',
      commit,
    )
  const last = !b.subtract && !i.balls.some((other) => other !== b && !other.subtract)
  return (
    html +
    size('너비', 'r', b.r) +
    size('높이', 'ry', b.ry ?? b.r) +
    '<button class="soft danger" data-action="delete">' +
    icon('Trash2', 16) +
    '덩어리 삭제</button>' +
    note(
      last
        ? '마지막 덩어리를 삭제하면 도형도 사라집니다.'
        : '드래그하거나 방향키로 옮기고, 가장자리 점으로 크기를 조절하세요.',
    )
  )
}

function applyShape(item, { state, commit, notify }, reopen, { split = false, editNodes = false } = {}) {
  const pieces = pathPieces(item, split)
  if (!pieces?.length) return notify('이 도형의 경로를 확정할 수 없어요. 원본을 유지했어요.')
  if (split && pieces.length === 1) return notify('서로 떨어진 면이 없어요.')
  if (!replaceObject(state, item, pieces)) return
  if (editNodes) state.mode = 'nodes'
  commit()
  reopen()
  notify(
    editNodes
      ? '면의 외곽 노드를 편집할 수 있습니다.'
      : split
        ? pieces.length + '개 도형으로 분리했어요.'
        : '현재 모양을 벡터 경로로 확정했어요.',
  )
}

function shapeActions(item, context, { cmd, row, note, reopen, rule }) {
  if (!canBake(item)) return ''
  const bake = item.cuts?.length || ['pen', 'blob'].includes(sourceKind(item))
  const separate = item.cuts?.length || /[mM]/.test(item.d.slice(1))
  if (!bake && !separate) return ''
  const apply = (split) =>
    applyShape(item, context, reopen, {
      split,
      editNodes: !split && isPen(item),
    })
  return (
    rule +
    row(
      (bake
        ? cmd(isPen(item) ? '선을 면으로 변환' : '형상 확정', () => apply(false), 'soft grow')
        : '') + (separate ? cmd('떨어진 면 분리', () => apply(true), 'soft grow') : ''),
    ) +
    note('지운 부분을 반영해 일반 벡터 경로로 바꿔요. 실행 취소로 원본을 복원할 수 있어요.')
  )
}

function strokeSettings(context, controls) {
  const { state: s, dock } = context
  const { range, segment, note, $, setRange } = controls
  if (s.tool === 'pen') return penSettings(context, controls)
  const limit = () => Math.max(1, Math.floor(s.eraser / 2))
  const partial = s.eraseMode === 'stroke'
  return (
    range(
      '굵기',
      s.eraser,
      (v) => {
        s.eraser = v
        const fade = Math.min(s.eraserEdge.fade, limit())
        if (partial) {
          const slider = $('input[aria-label="경계 범위"]')
          slider.max = $('input[aria-label="경계 범위 값"]').max = limit()
          setRange(slider, fade, fade !== s.eraserEdge.fade)
        } else if (fade !== s.eraserEdge.fade) s.eraserEdge = { ...s.eraserEdge, fade }
        dock()
      },
      1,
      180,
      ' px',
    ) +
    segment({ stroke: '부분 지우기', object: '도형 지우기' }, s.eraseMode, (k) => (s.eraseMode = k)) +
    (partial
      ? eraserEdgeSettings(controls, s.eraserEdge, limit(), (edge) => (s.eraserEdge = edge))
      : '') +
    note(
      '자동 모드에서는 처음 닿은 도형의 레이어를 지워요. 부분 지우기로 지운 자리는 도형을 옮겨도 그대로 유지돼요.',
    )
  )
}

function blobSettings({ state: s, selected, paint, commit, input }, { range, segment, note, advanced }) {
  const i = selected()
  const last = i?.balls ? i : null
  const set = (k, v) => {
    if (k === 'shape' || k === 'sub') s.primitive = ''
    s[k] = v
    if (last && (k === 'blend' || k === 'roundness')) {
      last[k] = v
      refresh(last)
      paint()
    }
    input.overlay()
  }
  return (
    segment({ circle: '원', drop: '물방울', square: '사각형' }, s.shape, (k) => set('shape', k)) +
    segment({ add: '합치기', sub: '깎기' }, s.sub ? 'sub' : 'add', (k) => set('sub', k === 'sub')) +
    range('기본 크기', s.blob, (v) => set('blob', v), 16, 480, ' px') +
    advanced(
      'blob-properties',
      range('결합 강도', s.blend * 100, (v) => set('blend', v / 100), 0, 100, '%', commit) +
        range('둥글기', s.roundness * 100, (v) => set('roundness', v / 100), 0, 100, '%', commit),
    ) +
    note(
      '누르거나 드래그해 크기를 정하세요. 같은 색의 도형이 가까워지면 서로 붙어요. 선택 도구에서 덩어리별로 분리할 수 있습니다.',
    )
  )
}

function transformSettings(context, controls) {
  const { state: s, selected, paint, commit, input, btn } = context
  const { range, segment, row, ico, cmd, note, reopen } = controls
  const i = selected()
  if (s.ids.size > 1)
    return (
      orderControls(s) +
      alignmentOptions(s) +
      note(
        '선택한 ' +
          s.ids.size +
          '개를 함께 이동하거나 모서리와 위쪽 점으로 크기와 회전을 조절하세요. Shift를 누르고 클릭하면 선택을 추가하거나 해제할 수 있어요.',
      ) +
      cmd(
        icon('Magnet', 16) + '격자 맞춤 · ' + (s.snap ? '켬' : '끔'),
        () => {
          s.snap = !s.snap
          reopen()
        },
        s.snap ? 'active' : 'soft',
      )
    )
  if (!i)
    return (
      '<button class="soft" data-action="selectAll">전체 선택</button>' +
      note(
        '도형을 누르거나 빈 곳에서 드래그해 여러 개를 감싸세요. Shift를 누르고 클릭하면 선택을 추가하거나 해제할 수 있어요.',
      )
    )
  let body = i.raster
    ? note('밑그림의 위치, 크기와 회전을 조절할 수 있어요.')
    : segment(
        { move: '이동', ...(i?.balls ? { balls: '덩어리' } : {}), nodes: '노드 편집' },
        s.mode,
        (k) => {
          s.ball = null
          s.mode = k
          input.overlay()
        },
      )
  if (i) {
    if (s.mode === 'nodes') return body + nodeOptions(i, context, controls) + orderControls(s)
    if (s.mode === 'balls' && i.balls) body += ballOptions(i, context, controls)
    if (s.mode === 'balls' && i.balls?.length > 1 && !i.balls.some((b) => b.subtract)) {
      body += cmd(
        '개별 도형으로 분리',
        () => {
          const pieces = i.balls.map((b) => {
            const obj = { ...i, balls: [b], id: id(), m: values(matrix(i)) }
            refresh(obj)
            return obj
          })
          if (!replaceObject(s, i, pieces, -1)) return
          commit()
          reopen()
        },
        'soft',
      )
    }
    if (s.mode === 'balls') return body
    body += orderControls(s)
    if (isPen(i)) body += penSettings(context, controls, i)
    if (i.stroke && i.stroke !== 'none')
      body += range(
        '윤곽선 굵기',
        i.width,
        (v) => {
          i.width = v
          paint()
        },
        0,
        60,
        ' px',
        commit,
      )
    const flip = (axis) => {
      const b = bounds(i),
        x = b.x + b.w / 2,
        y = b.y + b.h / 2
      i.m = values(
        matrix(i)
          .translate(x, y)
          .scale(axis === 'x' ? -1 : 1, axis === 'y' ? -1 : 1)
          .translate(-x, -y),
      )
      commit()
    }
    body += row(
      btn('duplicate', 'Copy', '복제') +
        btn('delete', 'Trash2', '삭제', 'danger') +
        ico('FlipHorizontal2', '좌우 반전', () => flip('x')) +
        ico('FlipVertical2', '상하 반전', () => flip('y')),
    )
  }
  body += cmd(
    icon('Magnet', 16) + '격자 맞춤 · ' + (s.snap ? '켬' : '끔'),
    () => {
      s.snap = !s.snap
      reopen()
    },
    s.snap ? 'active' : 'soft',
  )
  body += note('모서리로 크기 조절, 위쪽 점으로 회전합니다. Shift를 누르면 가로세로를 따로 조절합니다.')
  return body
}
