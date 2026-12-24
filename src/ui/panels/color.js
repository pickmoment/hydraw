import { icon } from '../icons.js'
import { escape as esc } from '../../shared/escape.js'
import { selectedItems } from '../../scene/selection.js'
import { colored } from '../../scene/object.js'
import { pickerHex } from '../../scene/gradient.js'

export const canGradient = (item) => !item.raster && colored(item.fill)

const targets = (s) => (s.tool === 'transform' ? selectedItems(s).filter(canGradient) : [])

function gradientSettings(items, { commit, paint }, { segment, range, cmd, row, note, $, reopen }) {
  if (!items.length) return ''
  const first = items[0]
  const start = pickerHex(first.fill)
  const g = first.gradient
  const mixed = items.some((item) => item.gradient?.type !== g?.type)
  const mode = mixed ? null : (g?.type ?? 'solid')
  let body =
    '<h3>선택한 도형 채우기</h3>' +
    segment({ solid: '단색', linear: '선형', radial: '방사형' }, mode, (type) => {
      for (const item of items) {
        if (type === 'solid') delete item.gradient
        else {
          // Keep existing stroke patches and apply the new fill to the entire face.
          delete item.contourFills
          if (item.patches) {
            item.patches = item.patches.filter((p) => p.stroke)
            if (!item.patches.length) delete item.patches
          }
          item.fill = pickerHex(item.fill)
          item.gradient = {
            type,
            angle: item.gradient?.angle ?? 0,
            end: item.gradient?.end ?? (item.fill.toLowerCase() === '#ffffff' ? '#5056e8' : '#ffffff'),
          }
        }
      }
      commit()
    })
  if (mixed) return body + note('여러 채우기 방식이 섞여 있어요. 함께 적용할 방식을 고르세요.')
  if (!g)
    return (
      body +
      (items.some((item) => item.patches || item.contourFills)
        ? note('그라데이션을 적용하면 면의 부분 채색을 덮어써요.')
        : '')
    )
  const preview = (angle) =>
    g.type === 'radial'
      ? `radial-gradient(circle, ${start}, ${g.end})`
      : `linear-gradient(${90 + angle}deg, ${start}, ${g.end})`
  body += `<div data-gradient-preview style="height:32px;border-radius:7px;border:1px solid var(--line);background:${preview(g.angle)}"></div>`
  body += row(
    `<label class="grow">시작 색 <input type="color" aria-label="시작 색" id="gradient-start" value="${start}"></label>` +
      cmd(
        icon('ArrowLeftRight', 16),
        () => {
          for (const item of items) {
            if (!item.gradient) continue
            const end = item.gradient.end
            item.gradient = { ...item.gradient, end: pickerHex(item.fill) }
            item.fill = end
          }
          commit()
          reopen()
        },
        'soft',
        '두 색 바꾸기',
      ) +
      `<label class="grow">끝 색 <input type="color" aria-label="끝 색" id="gradient-end" value="${g.end}"></label>`,
  )
  if (g.type === 'linear')
    body += range(
      '그라데이션 각도',
      g.angle,
      (angle) => {
        for (const item of items)
          if (item.gradient) {
            const g = item.gradient
            const r = Math.hypot(g.x2 - g.x1, g.y2 - g.y1)
            const a = (angle * Math.PI) / 180
            item.gradient = {
              ...g,
              angle,
              ...(r && { x2: g.x1 + r * Math.cos(a), y2: g.y1 + r * Math.sin(a) }),
            }
          }
        $('[data-gradient-preview]').style.background = preview(angle)
        paint(true)
      },
      0,
      360,
      '°',
      commit,
    )
  return body + note('단색으로 돌아가면 시작 색이 남아요. 팔레트에서 색을 고르면 단색으로 바뀌어요.')
}

const presetColors = [
  ['#FFF7EB', '#F18071', '#FEC552', '#95C3A0', '#8FB4D8', '#A295DE', '#343157'],
  ['#FFFCF5', '#AFE475', '#4DC6A1', '#73C7F4', '#FFCE48', '#FF929D', '#29303B'],
  ['#F8F4FF', '#A7A8F5', '#C6E9FF', '#EFA3BD', '#FF8E57', '#FFBD73', '#35354F'],
]
function hsl(hex) {
  const [r, g, b] = hex.match(/[0-9a-f]{2}/gi).map((v) => parseInt(v, 16) / 255)
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min,
    l = (max + min) / 2
  let h = !d ? 0 : max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [
    Math.round((60 * h + 360) % 360),
    Math.round(100 * (d ? d / (1 - Math.abs(2 * l - 1)) : 0)),
    Math.round(100 * l),
  ]
}
function rgb([h, s, l]) {
  l /= 100
  s /= 100
  const a = s * Math.min(l, 1 - l)
  return (
    '#' +
    [0, 8, 4]
      .map((n) => {
        const k = (n + h / 30) % 12
        return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
          .toString(16)
          .padStart(2, '0')
      })
      .join('')
  )
}

export function colorPanel(context, controls) {
  const { state: s, colors, dock, btn, color, notify, commit } = context
  const { $, range, note, cmd, rule, reopen } = controls
  const items = targets(s)
  const gradient = gradientSettings(items, context, controls)
  if (items.some((item) => item.gradient)) return gradient
  const doc = s.doc
  const hex = pickerHex(s.color)
  const vals = hsl(hex)
  const set = (c) => {
    s.color = c
    colors()
    dock()
    $('#hex').value = c
    $('#custom').value = c
  }
  let body =
    gradient +
    '<div class="row"><input id="custom" aria-label="색상 선택" type="color" value="' +
    hex +
    '"><input id="hex" aria-label="HEX" maxlength="7" value="' +
    hex +
    '">' +
    btn('pick', 'Pipette', '스포이트') +
    '</div>'
  body += ['색상', '채도', '밝기']
    .map((name, j) =>
      range(
        name,
        vals[j],
        (v) => {
          vals[j] = v
          set(rgb(vals))
        },
        0,
        j === 0 ? 360 : 100,
        j === 0 ? '°' : '%',
        () => color(s.color),
      ),
    )
    .join('')
  body +=
    note('바꿀 팔레트 색을 선택하세요.') +
    '<div class="chips">' +
    doc.palette
      .map((c, j) =>
        cmd(
          '<i style="background:' +
            esc(c) +
            ';border:1px solid #2030471a;border-radius:50%;width:26px;height:26px"></i>',
          () => {
            doc.palette[j] = s.color
            color(s.color)
            commit()
            reopen()
          },
          'grow',
          '색상 교체 ' + (j + 1),
        ),
      )
      .join('') +
    '</div>' +
    rule
  let saved = []
  try {
    const palettes = JSON.parse(localStorage.getItem('hydraw-palettes') || '[]')
    if (Array.isArray(palettes))
      saved = palettes.filter(
        (palette) =>
          Array.isArray(palette) &&
          palette.length &&
          palette.every((value) => typeof value === 'string' && CSS.supports('color', value)),
      )
  } catch {}
  body +=
    '<h3>추천 · 저장한 팔레트</h3>' +
    [...presetColors, ...saved]
      .map((set, j) =>
        cmd(
          '<span class="colorset">' +
            set.map((c) => `<i style="background:${esc(c)}"></i>`).join('') +
            '</span>' +
            icon('ChevronRight', 16),
          () => {
            doc.palette = [...set]
            color(set.at(-1))
            commit()
            reopen()
          },
          '',
          '팔레트 ' + (j + 1),
        ),
      )
      .join('')
  body += cmd(
    '현재 팔레트 저장',
    () => {
      if (!doc.palette.length) return notify('저장할 팔레트를 먼저 선택하세요.')
      try {
        localStorage.setItem('hydraw-palettes', JSON.stringify([...saved, doc.palette]))
        reopen()
        notify('이 브라우저에 저장했어요.')
      } catch {
        notify('저장 공간을 확인해 주세요.')
      }
    },
    'soft',
  )
  return body
}

export function bindColorInputs({ state, color, commit }, { $, reopen }) {
  if ($('#gradient-start')) {
    const items = targets(state)
    for (const key of ['start', 'end']) {
      $('#gradient-' + key).onchange = (e) => {
        for (const item of items) {
          if (!item.gradient) continue
          if (key === 'start') item.fill = e.target.value
          else item.gradient = { ...item.gradient, end: e.target.value }
        }
        commit()
        reopen()
      }
    }
    return
  }
  if (!$('#hex')) return
  $('#hex').onchange = (e) => {
    const val = e.target.value.replace(/^#/, '')
    if (/^[a-f0-9]{6}$/i.test(val)) color('#' + val)
    reopen()
  }
  $('#custom').onchange = (e) => {
    color(e.target.value)
    reopen()
  }
}
