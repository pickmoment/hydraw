import { icon } from '../icons.js'
import { refresh, bounds, values, matrix, id } from '../../scene/index.js'
import { fillSettings } from './fill.js'

export function symmetryPanel({ state: s, input }, { segment, range, note }) {
  let body = segment({ none: '끔', mirror: '좌우', radial: '방사형' }, s.sym, (k) => {
    s.sym = k
    input.overlay()
  })
  if (s.sym === 'radial')
    body += range(
      '분할 수',
      s.rays,
      (v) => {
        s.rays = v
        input.overlay()
      },
      3,
      16,
      '개',
    )
  body += note('캔버스 중심을 기준으로 새로 그리는 펜과 블롭을 대칭으로 복제합니다.')
  return body
}

export function toolPanel(context, controls) {
  switch (context.state.tool) {
    case 'pen':
    case 'eraser':
      return strokeSettings(context, controls)
    case 'blob':
      return blobSettings(context, controls)
    case 'fill':
      return fillSettings(context, controls)
    default:
      return transformSettings(context, controls)
  }
}

function strokeSettings({ state: s, selected, paint, commit, dock }, { range, segment, note }) {
  const t = s.tool
  const i = selected()
  const last = i?.points && (t === 'eraser') === !!i.erase ? i : null
  const edit = (k, v) => {
    if (last) {
      last[k] = v
      refresh(last)
      paint(true)
    }
  }
  let body = range(
    '굵기',
    s[t],
    (v) => {
      s[t] = v
      edit('size', v)
      dock()
    },
    1,
    180,
    ' px',
    commit,
  )
  if (t === 'pen') {
    body +=
      range(
        '손떨림 보정',
        s.smoothing * 100,
        (v) => {
          s.smoothing = v / 100
          edit('smoothing', v / 100)
        },
        0,
        100,
        '%',
        commit,
      ) +
      '<h3>펜촉</h3>' +
      segment({ round: '둥근 펜', taper: '붓펜', flat: '납작 펜' }, s.tip, (k) => {
        s.tip = k
        edit('tip', k)
        commit()
      })
    body += note(last ? '마지막 획과 다음 획에 반영됩니다.' : '펜의 필압과 기울기를 지원해요.')
  } else
    body +=
      segment({ stroke: '부분 지우기', object: '도형 지우기' }, s.eraseMode, (k) => (s.eraseMode = k)) +
      note('자동 모드에서는 처음 닿은 도형의 레이어를 지워요.')
  return body
}

function blobSettings({ state: s, selected, paint, commit }, { range, segment, note }) {
  const i = selected()
  const last = i?.balls ? i : null
  const set = (k, v) => {
    s[k] = v
    if (last) {
      last[k] = v
      refresh(last)
      paint(true)
    }
  }
  return (
    segment({ circle: '원', drop: '물방울', square: '사각형' }, s.shape, (k) => (s.shape = k)) +
    segment({ add: '합치기', sub: '깎기' }, s.sub ? 'sub' : 'add', (k) => (s.sub = k === 'sub')) +
    range('기본 크기', s.blob, (v) => (s.blob = v), 16, 480, ' px') +
    range('결합 강도', s.blend * 100, (v) => set('blend', v / 100), 0, 100, '%', commit) +
    range('둥글기', s.roundness * 100, (v) => set('roundness', v / 100), 0, 100, '%', commit) +
    note(
      '누르거나 드래그해 크기를 정하세요. 같은 색 블롭이 가까워지면 서로 붙어요. 변형에서 덩어리별로 분리할 수 있습니다.',
    )
  )
}

function transformSettings(
  { state: s, selected, paint, commit, input, btn },
  { range, segment, row, ico, cmd, note, reopen },
) {
  const doc = s.doc
  const i = selected()
  let body = segment(
    { move: '이동', ...(i?.balls ? { balls: '덩어리' } : {}), nodes: '조절점', pro: '프로 노드' },
    s.mode,
    (k) => {
      s.mode = k
      input.overlay()
    },
  )
  if (i) {
    if (s.mode === 'balls' && i.balls?.length > 1 && !i.balls.some((b) => b.subtract)) {
      body += cmd(
        '개별 도형으로 분리',
        () => {
          const layer = doc.layers.find((l) => l.items.includes(i))
          const pieces = i.balls.map((b) => {
            const obj = { ...i, balls: [b], id: id(), m: values(matrix(i)) }
            refresh(obj)
            return obj
          })
          layer.items.splice(layer.items.indexOf(i), 1, ...pieces)
          s.selected = pieces.at(-1).id
          s.mode = 'move'
          commit()
          reopen()
        },
        'soft',
      )
    }
    if (i.points)
      body += range(
        '선 굵기',
        i.size,
        (v) => {
          i.size = v
          refresh(i)
          paint(true)
        },
        1,
        180,
        ' px',
        commit,
      )
    if (i.stroke && i.stroke !== 'none')
      body += range(
        '윤곽선 굵기',
        i.width,
        (v) => {
          i.width = v
          paint(true)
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
  body += note(
    !i
      ? '캔버스에서 편집할 대상을 선택하세요.'
      : s.mode === 'move'
        ? '모서리로 크기 조절, 위쪽 점으로 회전합니다. Shift를 누르면 가로세로를 따로 조절합니다.'
        : s.mode === 'balls'
          ? '가운데 점으로 이동하거나 옆 점으로 크기를 바꾸세요.'
          : '점을 움직이면 일반 벡터 경로로 변환돼요. 실행 취소로 원본을 복구할 수 있어요.',
  )
  return body
}
