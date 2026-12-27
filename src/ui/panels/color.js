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
        delete item.underpaint
        delete item.coatOpacity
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
        paint()
      },
      0,
      360,
      '°',
      commit,
    )
  return body + note('팔레트에서 시작 색을 바꿀 수 있어요. 단색으로 돌아가면 시작 색이 남아요.')
}

function hsv(hex) {
  const [r, g, b] = hex.match(/[0-9a-f]{2}/gi).map((v) => parseInt(v, 16) / 255)
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min
  let h = !d ? 0 : max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [Math.round((60 * h + 360) % 360), Math.round(max ? (100 * d) / max : 0), Math.round(100 * max)]
}
function rgb([h, s, v]) {
  v /= 100
  s /= 100
  return (
    '#' +
    [5, 3, 1]
      .map((n) => {
        const k = (n + h / 60) % 6
        return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))))
          .toString(16)
          .padStart(2, '0')
      })
      .join('')
  )
}

function previewColor($, [h, s, v], hex = rgb([h, s, v])) {
  const styles = $('.color-picker').style
  styles.setProperty('--hue', rgb([h, 100, 100]))
  styles.setProperty('--sat', s + '%')
  styles.setProperty('--dark', 100 - v + '%')
  styles.setProperty('--tint', rgb([h, s, 100]))
  styles.setProperty('--gray-end', rgb([h, 0, v]))
  styles.setProperty('--color-end', rgb([h, 100, v]))
  $('#hex').value = hex.toUpperCase()
  $('#custom').value = hex
}

export function colorPanel(context, controls) {
  const { state: s, btn, color, commit } = context
  const { $, range, note, cmd, reopen } = controls
  const items = targets(s)
  const gradient = gradientSettings(items, context, controls)
  if (items.some((item) => item.gradient)) return gradient
  const doc = s.doc
  const hex = pickerHex(s.tool === 'wash' ? s.wash.color : s.color)
  const vals = hsv(hex)
  let body =
    gradient +
    '<div class="mobile-palette" role="group" aria-label="팔레트와 최근 색상"></div>' +
    '<div class="row color-inputs"><input id="custom" aria-label="색상 선택" type="color" value="' +
    hex +
    '"><input id="hex" aria-label="HEX" maxlength="7" value="' +
    hex +
    '">' +
    btn('pick', 'Pipette', '스포이트') +
    '</div><div class="color-picker"><div class="color-field" aria-hidden="true"><i></i></div>'
  body +=
    ['색상', '채도', '밝기']
      .map((name, j) =>
        range(
          name,
          vals[j],
          () => previewColor($, pickerValues($)),
          0,
          j === 0 ? 360 : 100,
          j === 0 ? '°' : '%',
          () => color($('#hex').value.toLowerCase()),
        ),
      )
      .join('') + '</div>'
  body +=
    note('현재 색으로 교체할 팔레트 칸을 누르세요.') +
    '<div class="chips palette-slots">' +
    [...doc.palette]
      .reverse()
      .map((c, j) =>
        cmd(
          '<i style="background:' +
            esc(c) +
            ';border:1px solid #2030471a;border-radius:50%;width:26px;height:26px"></i>',
          () => {
            doc.palette[doc.palette.length - 1 - j] = s.tool === 'wash' ? s.wash.color : s.color
            commit()
            reopen()
          },
          'grow',
          '색상 교체 ' + (j + 1),
        ),
      )
      .join('') +
    '</div>'
  return body
}

function pickerValues($) {
  return Array.from($('.color-picker').querySelectorAll('[data-range]'), (el) => el.valueAsNumber)
}

export function bindColorInputs({ state, color, colors, commit }, { $, reopen, setRange }) {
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
  colors()
  previewColor($, pickerValues($), pickerHex(state.tool === 'wash' ? state.wash.color : state.color))
  const field = $('.color-field')
  const [, saturation, brightness] = $('.color-picker').querySelectorAll('[data-range]')
  function move(e) {
    if (!field.hasPointerCapture(e.pointerId)) return
    const box = field.getBoundingClientRect()
    setRange(saturation, (100 * (e.clientX - box.left)) / box.width)
    setRange(brightness, (100 * (box.bottom - e.clientY)) / box.height)
    previewColor($, pickerValues($))
  }
  field.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return
    field.setPointerCapture(e.pointerId)
    move(e)
  }
  field.onpointermove = move
  field.onpointerup = (e) => {
    if (!field.hasPointerCapture(e.pointerId)) return
    move(e)
    color($('#hex').value.toLowerCase())
  }
  field.onpointercancel = reopen
  $('#hex').onfocus = (e) => e.target.select()
  $('#hex').onkeydown = (e) => {
    if (e.key === 'Enter') e.target.blur()
  }
  $('#hex').onchange = (e) => {
    const val = e.target.value.replace(/^#/, '')
    if (/^[a-f0-9]{3}$/i.test(val)) color('#' + val.replace(/./g, '$&$&'))
    else if (/^[a-f0-9]{6}$/i.test(val)) color('#' + val)
    reopen()
  }
  $('#custom').onchange = (e) => {
    color(e.target.value)
    reopen()
  }
}
