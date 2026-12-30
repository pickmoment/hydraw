import { icon } from '../icons.js'
import { edgeScale } from '../../effects/edges.js'
import { nodeEdit, deletionLimit, hasHandles, setNodeType } from '../../scene/node-edit.js'
import { colored } from '../../scene/object.js'
import { canBake, previewNodeReduction, reduceSelectedNodes } from '../../scene/path-operations.js'
import { isPen } from '../../scene/source.js'
import { edgeSettings } from './fill.js'
import { applyShape } from './shapes.js'

export function reduceOptions(items, { state, commit, notify }, { cmd, range, note, rule, reopen, $ }) {
  const describe = ({ before, after }) =>
    after < before ? `${before}개 → ${after}개` : before ? `현재 ${before}개` : '적용할 경로 없음'
  const help = ({ before, after }) => {
    if (!before) return '단순화할 수 있는 벡터 경로를 선택하세요.'
    if (before === after) return '현재 강도에서는 더 줄일 수 있는 노드가 없습니다.'
    if (state.sketching)
      return '선택한 밑그림 선 한 획만 바뀝니다. 강도가 높을수록 모양이 더 달라질 수 있어요.'
    if (state.mode === 'cuts') return '선택한 지우개 획의 경계를 단순화합니다.'
    return '현재 경로에 적용됩니다. 강도가 높을수록 모양이 더 달라질 수 있습니다.'
  }
  const plan = previewNodeReduction(state, items)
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

export function nodeOptions(i, context, controls) {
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
    note(help + (editingCut ? '' : isPen(i) ? ' 중심선을 수정해도 펜 속성은 유지됩니다.' : '')) +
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
