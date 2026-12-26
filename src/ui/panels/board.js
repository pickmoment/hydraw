import { boards, looks, media, newBoard, styledBoard } from '../../effects/materials.js'
import { drawBoard } from '../../effects/paint.js'
import { drawItem } from '../../scene/canvas.js'
import { pickerHex } from '../../scene/gradient.js'

// Render the same stroke for every medium so only the paint changes.
const swatch =
  'M6 24Q3 18 12 13Q36 3 66 5L61 8L70 9L66 11Q78 15 69 20L73 23L63 25Q40 32 15 31L20 28L7 29L10 25Z'
export function paintSample(c, state, options = {}) {
  const { d = swatch, touches, doc = state.doc } = options
  const style = { ...state.fillStyle, ...options }
  const ctx = c.getContext('2d')
  const w = c.width / 2
  const h = c.height / 2
  const board = styledBoard(doc)
  const fill = pickerHex(state.color)
  const radial = style.type === 'radial'
  const gradient =
    style.type === 'solid'
      ? undefined
      : {
          type: style.type,
          end: style.end,
          startAlpha: style.startAlpha,
          endAlpha: style.endAlpha,
          x1: radial ? w / 2 : 0,
          y1: h / 2,
          x2: radial ? w / 2 + Math.min(w, h) / 2 : w,
          y2: h / 2,
        }
  ctx.resetTransform()
  ctx.clearRect(0, 0, c.width, c.height)
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.fillStyle = doc.bg
  ctx.fillRect(0, 0, w, h)
  if (style.overpaint) {
    ctx.save()
    ctx.clip(new Path2D(d))
    ctx.fillStyle = fill
    ctx.globalAlpha = 0.18
    ctx.fillRect(w / 2, 0, w / 2, h)
    ctx.restore()
  }
  drawItem(
    ctx,
    {
      d,
      fill,
      gradient,
      medium: style.medium === 'plain' ? undefined : style.medium,
      strength: style.strength,
      look: style.look,
      lookStrength: style.lookStrength,
      grainScale: style.grainScale,
      grainAngle: style.grainAngle,
      character: style.character,
      coatOpacity: style.overpaint ? style.coatOpacity : undefined,
      touches,
    },
    board,
  )
  drawBoard(ctx, board, 2)
}

function boardSample(c, doc) {
  const ctx = c.getContext('2d')
  ctx.resetTransform()
  ctx.clearRect(0, 0, c.width, c.height)
  ctx.fillStyle = doc.bg
  ctx.fillRect(0, 0, c.width, c.height)
  drawBoard(ctx, styledBoard(doc), 2)
}

function choices(
  title,
  options,
  selected,
  select,
  draw,
  { cmd, preview, reopen },
  height,
  plainLabel = '기본',
) {
  const button = (key) =>
    cmd(
      key === 'plain' ? plainLabel : preview((c) => draw(c, key), 160, height) + options[key].name,
      () => {
        select(key)
        reopen()
      },
      key === selected ? 'active' : '',
      '',
      false,
      key === selected,
    )
  return `<div class="material-picker" role="group" aria-label="${title}">
    <div class="line"><h3>${title}${selected === null ? ' · 혼합' : ''}</h3>${button('plain')}</div>
    <div class="material-grid">${Object.keys(options).slice(1).map(button).join('')}</div>
  </div>`
}

export function mediumChoices(s, controls, refresh, selected = s.fillStyle.medium) {
  const style = s.fillStyle
  return choices(
    '채색 재료',
    media,
    selected,
    (k) => {
      if (k !== style.medium) {
        style.character = 0.5
        if (!style.strength && k !== 'plain') style.strength = 0.7
      }
      style.medium = k
      refresh()
    },
    (c, medium) =>
      paintSample(c, s, {
        medium,
        strength: medium === style.medium ? style.strength : style.strength || 0.7,
        character: medium === style.medium ? style.character : 0.5,
      }),
    controls,
    72,
  )
}

export function faceLookChoices(s, controls, refresh, selected = s.fillStyle.look ?? 'plain') {
  const style = s.fillStyle
  return choices(
    '면 화풍',
    looks,
    selected,
    (look) => {
      style.look = look
      refresh()
    },
    (c, look) => paintSample(c, s, { look }),
    controls,
    72,
    '기본 면 화풍',
  )
}

export function boardPanel({ state, paint, commit }, controls) {
  const { range, advanced, colorWell, $ } = controls
  const doc = state.doc
  const board = doc.board
  const kind = board?.kind ?? 'plain'
  const setKind = (k) => {
    if (k === kind) return
    if (k === 'plain') delete doc.board
    else doc.board = newBoard(k)
    doc.bg = boards[k].color
    commit()
  }
  let body = choices(
    '그림판 종류',
    boards,
    kind,
    setKind,
    (c, k) => boardSample(c, { ...doc, board: newBoard(k), bg: boards[k].color }),
    controls,
    100,
  )
  body += `<div class="board-color">${colorWell('배경색', pickerHex(doc.bg), (v) => {
    doc.bg = v
    commit()
    controls.reopen()
  })}</div>`
  if (board) {
    const slider = (key, name, min = 0, max = 100) => {
      const degrees = key === 'angle'
      const factor = degrees ? 1 : 100
      return range(
        name,
        board[key] * factor,
        (v) => {
          doc.board = { ...doc.board, [key]: v / factor }
          paint()
          controls.drawPreviews()
        },
        min,
        max,
        degrees ? '°' : '%',
        commit,
      )
    }
    body +=
      slider('strength', '재질 강도') +
      slider('scale', '결 크기', 50, 300) +
      advanced('board-light', slider('angle', '광원 방향', 0, 360) + slider('shadow', '결 그림자'))
  }
  const wholeLook = choices(
    '그림 전체 화풍',
    looks,
    doc.look ?? 'plain',
    (look) => {
      if (look === (doc.look ?? 'plain')) return
      if (look === 'plain') {
        delete doc.look
        delete doc.lookStrength
      } else {
        doc.look = look
        doc.lookStrength ??= 0.5
      }
      commit()
    },
    (c, look) => paintSample(c, state, { look: 'plain', doc: { ...doc, look } }),
    controls,
    72,
    '기본 전체 화풍',
  )
  const strength =
    doc.look && doc.look !== 'plain'
      ? range(
          '그림 전체 화풍 강도',
          (doc.lookStrength ?? 0.5) * 100,
          (v) => {
            doc.lookStrength = v / 100
            $('[data-whole-look-zero]').hidden = v !== 0
            paint()
            controls.drawPreviews()
          },
          0,
          100,
          '%',
          commit,
        ) +
        `<p class="small" data-whole-look-zero${doc.lookStrength !== 0 ? ' hidden' : ''}>그림 전체 화풍 강도가 0%이면 화풍 효과가 표시되지 않아요.</p>`
      : ''
  return (
    body +
    '<button class="soft" data-action="artLooks">전체·부분 화풍 편집</button>' +
    advanced('whole-look', wholeLook + strength, '그림 전체 화풍')
  )
}
