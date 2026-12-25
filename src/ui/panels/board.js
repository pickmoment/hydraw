import { boards, media, newBoard } from '../../effects/materials.js'
import { drawBoard } from '../../effects/paint.js'
import { drawItem } from '../../scene/canvas.js'
import { pickerHex } from '../../scene/gradient.js'

// Render the same stroke for every medium so only the paint changes.
const swatch =
  'M6 24Q3 18 12 13Q36 3 66 5L61 8L70 9L66 11Q78 15 69 20L73 23L63 25Q40 32 15 31L20 28L7 29L10 25Z'
function sample(c, board, bg, medium, color, strength) {
  const ctx = c.getContext('2d')
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, c.width / 2, c.height / 2)
  if (medium) drawItem(ctx, { d: swatch, fill: color, medium, strength }, board)
  drawBoard(ctx, board, 2)
}

function choices(title, options, selected, select, draw, { cmd, preview, reopen }, height) {
  const button = (key) =>
    cmd(
      (key === 'plain' ? '' : preview((c) => draw(c, key), 160, height)) + options[key].name,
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
    <div class="line"><h3>${title}</h3>${button('plain')}</div>
    <div class="material-grid">${Object.keys(options).slice(1).map(button).join('')}</div>
  </div>`
}

export function mediumChoices(s, controls, refresh) {
  const style = s.fillStyle
  return choices(
    '화풍',
    media,
    style.medium,
    (k) => {
      style.medium = k
      refresh()
    },
    (c, key) => sample(c, s.doc.board, s.doc.bg, key, s.color, style.strength),
    controls,
    72,
  )
}

export function boardPanel({ state, paint, commit }, controls) {
  const { range, advanced, colorWell, note } = controls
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
    (c, k) => sample(c, newBoard(k), boards[k].color),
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
  return (
    body +
    note(
      '그림판을 바꾸면 그림 전체에 재질과 기본 배경색이 적용됩니다. 면마다 다른 화풍은 채우기에서 고르세요.',
    )
  )
}
