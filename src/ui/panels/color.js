import { icon } from '../icons.js'
import { escape as esc } from '../../shared/escape.js'

const presetColors = [
  ['#FFF7EB', '#F18071', '#FEC552', '#95C3A0', '#8FB4D8', '#A295DE', '#343157'],
  ['#FFFCF5', '#AFE475', '#4DC6A1', '#73C7F4', '#FFCE48', '#FF929D', '#29303B'],
  ['#F8F4FF', '#A7A8F5', '#C6E9FF', '#EFA3BD', '#FF8E57', '#FFBD73', '#35354F'],
]
// A project can store CSS colors. Both color pickers edit their RGB components.
export function pickerHex(color) {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
}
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

export function colorPanel(
  { state: s, colors, dock, btn, color, notify, commit },
  { $, range, note, cmd, rule, reopen },
) {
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
    saved = JSON.parse(localStorage.getItem('hydraw-palettes') || '[]')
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

export function bindColorInputs({ color }, { $, reopen }) {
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
