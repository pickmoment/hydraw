import { icon } from '../icons.js'
import { layer, drawItem } from '../../scene/index.js'
import { pruneGroups } from '../../scene/hierarchy.js'
import { escape as esc } from '../../shared/escape.js'

export function layersPanel(
  { state: s, activeLayer, commit, input, rename, paint },
  { segment, reopen, ico, cmd, row, rule, sel, range },
) {
  const doc = s.doc
  const l = activeLayer()
  const change = (fn) => {
    fn()
    s.selected = null
    commit()
    reopen()
  }
  const ix = doc.layers.indexOf(l)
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
    '<div>' +
    [...doc.layers]
      .reverse()
      .map((o) => {
        const select = () => {
          s.pin = o.id
          s.selected = null
          input.overlay()
          reopen()
        }
        return (
          `<div class="layerRow ${l === o ? 'current' : ''}">` +
          ico(o.visible ? 'Eye' : 'EyeOff', o.visible ? '숨기기' : '보이기', () =>
            change(() => (o.visible = !o.visible)),
          ) +
          cmd('<canvas></canvas><span>' + esc(o.name) + '</span>', select, 'grow') +
          ico(o.locked ? 'Lock' : 'LockOpen', o.locked ? '잠금 해제' : '레이어 잠금', () =>
            change(() => (o.locked = !o.locked)),
          ) +
          '</div>'
        )
      })
      .join('') +
    '</div>'
  body += row(
    ico('Plus', '새 레이어', () =>
      change(() => {
        const n = layer('레이어 ' + (doc.layers.length + 1))
        doc.layers.splice(ix + 1, 0, n)
        s.pin = n.id
      }),
    ) +
      ico('Pencil', '이름 변경', () => rename(l)) +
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
    range(
      '불투명도',
      l.opacity * 100,
      (v) => {
        l.opacity = v / 100
        paint(true)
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
    },
    'soft',
  )
  return body
}

export function drawLayerPreviews({ panel, state }) {
  const doc = state.doc
  panel.querySelectorAll('canvas').forEach((c, j) => {
    c.width = 120
    c.height = 90
    const ctx = c.getContext('2d')
    const s = Math.min(c.width / doc.width, c.height / doc.height)
    ctx.translate((c.width - doc.width * s) / 2, (c.height - doc.height * s) / 2)
    ctx.scale(s, s)
    ctx.beginPath()
    ctx.rect(0, 0, doc.width, doc.height)
    ctx.clip()
    for (const item of doc.layers.at(-1 - j).items) drawItem(ctx, item)
  })
}
