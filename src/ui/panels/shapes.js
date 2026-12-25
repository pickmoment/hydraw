import { canBake, pathPieces, replaceObject } from '../../scene/path-operations.js'
import { isPen } from '../../scene/source.js'

export function applyShape(
  item,
  { state, commit, notify },
  reopen,
  { split = false, editNodes = false } = {},
) {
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

export function shapeActions(item, context, { cmd, row, note, reopen, rule }) {
  if (!canBake(item)) return ''
  const bake = item.cuts?.length || isPen(item)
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
