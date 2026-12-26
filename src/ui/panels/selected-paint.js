import { edgeScale } from '../../effects/edges.js'
import { pickerHex } from '../../scene/gradient.js'
import { paintFaces, selectMatching, changeFaces } from '../../scene/selected-paint.js'
import { selectedItems, selectMatchingPens } from '../../scene/selection.js'
import { isPen } from '../../scene/source.js'
import { fillModes } from '../tool-labels.js'
import { mediumChoices, faceLookChoices } from './board.js'
import { penSettings } from './pen.js'
import { touchSettings } from './touch.js'
import { eraserSettings } from './eraser.js'
import { canGradient } from './color.js'

export function selectionOptions({ state: s, input, open, close, notify }, controls, items) {
  const { cmd, row, note, reopen } = controls
  const faces = paintFaces(s, false, items)
  const pens = items.filter(isPen)
  function update() {
    input.overlay()
    reopen()
  }
  const mode = cmd(
    s.faceSelection ? '도형 선택으로 돌아가기' : '면 선택',
    () => {
      const entering = !s.faceSelection
      s.selected = null
      if (entering) s.faceSelection = new Map()
      update()
    },
    'soft grow',
  )
  const lasso = cmd(
    '자유 영역 선택',
    () => {
      s.picking = 'lasso'
      close()
      input.overlay()
      notify('도형을 둘러싸세요. Shift를 누르면 기존 선택에 추가해요.')
    },
    'soft grow',
  )
  let body = row(mode + (s.faceSelection ? '' : lasso))
  if (s.faceSelection)
    body += note(
      '선택한 면 ' +
        faces.length +
        '개 · 면을 눌러 추가하거나 빼세요. 채우기에서 재료와 화풍을 바꿀 수 있어요.',
    )
  const match = (label, key) =>
    cmd(
      label,
      () => {
        selectMatching(s, key)
        update()
      },
      'soft grow',
    )
  if (faces.length) {
    body += row(match('같은 색', 'fill') + match('같은 재료', 'medium') + match('같은 화풍', 'look'))
  }
  const gradient = items.some(canGradient) ? cmd('그라데이션', () => open('color'), 'soft grow') : ''
  if (faces.length || gradient)
    body +=
      '<div class="row selection-paint">' +
      (faces.length
        ? '<button class="soft grow" data-action="tool:fill">선택한 면 채색 편집</button>'
        : '') +
      gradient +
      '</div>'
  if (pens.length) {
    body += cmd(
      '같은 펜 종류',
      () => {
        const tips = new Set(pens.map((i) => i.tip))
        selectMatchingPens(s, tips)
        update()
      },
      'soft',
    )
  }
  return body
}

function fillSelection({ state: s, commit, paint }, controls, faces) {
  const { range, segment, advanced, colorWell, reopen, note, drawPreviews } = controls
  const first = faces[0].source
  const g = first.gradient
  const mixed = (read) => faces.some((face) => read(face) !== read(faces[0]))
  const common = (read) => (mixed(read) ? null : read(faces[0]))
  const type = common(({ source }) => source.gradient?.type ?? 'solid')
  const medium = common(({ source }) => source.medium ?? 'plain')
  const look = common(({ source }) => source.look ?? 'plain')
  // Swatches use a private sample. Editing a selection leaves the drawing defaults alone.
  const style = {
    type: g?.type ?? 'solid',
    end: g?.end ?? '#ffffff',
    startAlpha: g?.startAlpha ?? 1,
    endAlpha: g?.endAlpha ?? 1,
    medium: first.medium ?? 'plain',
    strength: first.strength ?? 0.7,
    grainAngle: first.grainAngle ?? 0,
    grainScale: first.grainScale ?? 1,
    character: first.character ?? 0.5,
    look: first.look ?? 'plain',
    lookStrength: first.lookStrength ?? 0.5,
    overpaint: first.coatOpacity != null,
    coatOpacity: first.coatOpacity,
  }
  const sample = { doc: s.doc, color: first.fill, fillStyle: style }
  const apply = (key, value) => {
    changeFaces(faces, key, value)
    commit()
  }
  function slider(label, key, fallback, min = 0, max = 100, unit = '%', scale = 100) {
    const read = ({ source, item }) =>
      key === 'fade'
        ? (source.fade ?? 0) * edgeScale(item)
        : (source.gradient?.[key] ?? source[key] ?? fallback)
    return range(
      label,
      read(faces[0]) * scale,
      (v) => {
        style[key] = v / scale
        changeFaces(faces, key, style[key])
        paint()
        drawPreviews()
      },
      min,
      max,
      unit,
      commit,
      mixed(read),
    )
  }
  function well(label, key, value) {
    return colorWell(label, pickerHex(value), (v) => {
      apply(key, v)
      reopen()
    })
  }
  let body =
    '<h3>채색 방식' +
    (type ? '' : ' · 혼합') +
    '</h3>' +
    segment(fillModes, type, (v) => apply('type', v))
  if (mixed(({ source }) => source.fill)) body += note('밑색 · 혼합')
  if (type && type !== 'solid') {
    if (mixed(({ source }) => source.gradient.end)) body += note('끝 색 · 혼합')
    body +=
      '<div class="fill-stops">' +
      well('시작 색', 'fill', first.fill) +
      '<span></span>' +
      well('끝 색', 'end', g.end) +
      '</div>' +
      slider('시작 불투명도', 'startAlpha', 1) +
      slider('끝 불투명도', 'endAlpha', 1)
    if (type === 'linear') body += slider('그라데이션 각도', 'angle', 0, 0, 360, '°', 1)
  }
  body += slider('면 불투명도', 'coatOpacity', 1, 1)
  body += mediumChoices(sample, controls, () => apply('medium', style.medium), medium)
  if (faces.some(({ source }) => source.medium)) {
    if (medium === null) body += note('재료 설정은 재료가 있는 면에만 적용돼요.')
    body +=
      slider('재료 강도', 'strength', 0.7) +
      advanced(
        'fill-grain',
        slider('재료 결 크기', 'grainScale', 1, 25, 400) +
          slider('재료 결 방향', 'grainAngle', 0, 0, 360, '°', 1) +
          slider('재료 표현', 'character', 0.5),
        '재료 결 설정',
      )
  }
  body += advanced(
    'fill-look',
    faceLookChoices(sample, controls, () => apply('look', style.look), look) +
      (faces.some(({ source }) => source.look) ? slider('면 화풍 강도', 'lookStrength', 0.5) : ''),
    look === null ? '면 화풍 선택 · 혼합' : '면 화풍 선택',
  )
  return (
    body +
    advanced(
      'fill-edges',
      slider('경계 범위', 'fade', 0, 0, 96, 'px', 1) +
        slider('최종 불투명도', 'edgeAlpha', 0) +
        slider('경계 확장', 'offset', 0, -32, 32, 'px', 1),
      '경계 설정',
    )
  )
}

export function selectionTool(context, controls) {
  const { state: s, input } = context
  const { cmd, note, reopen } = controls
  const faces = s.tool === 'fill' || s.tool === 'touch' ? paintFaces(s) : []
  const label = { pen: '새로 그리기', fill: '새로 채우기', eraser: '선택 해제', touch: '선택 해제' }[
    s.tool
  ]
  const clear = cmd(
    label,
    () => {
      s.selected = null
      input.overlay()
      reopen()
    },
    'soft',
  )
  const heading = (text, help = '') =>
    `<div class="selection-mode"><div class="line"><h3>${text}</h3>${clear}</div>${help ? note(help) : ''}</div>`
  if (s.tool === 'fill')
    return (
      heading(
        '선택한 면 ' + faces.length + '개',
        '색과 재료가 선택한 면 전체에 적용돼요. 한 영역만 칠하려면 새로 채우기를 누르세요.',
      ) +
      (faces.length
        ? fillSelection(context, controls, faces)
        : note('채색할 면이 없어요. 펜으로 그린 획은 펜에서 편집하세요.'))
    )
  if (s.tool === 'pen') {
    const pens = selectedItems(s).filter(isPen)
    return (
      heading('선택한 펜 획 ' + pens.length + '개', '색과 굵기가 선택한 획에 적용돼요.') +
      (pens.length
        ? penSettings(context, controls, pens[0], pens)
        : note('펜으로 그린 획을 선택하세요.'))
    )
  }
  if (s.tool === 'touch') {
    const target = faces.find(({ source }) => source.medium && source.strength)?.source
    const sample = target
      ? {
          color: target.fill,
          doc: s.doc,
          fillStyle: {
            ...s.fillStyle,
            type: 'solid',
            overpaint: false,
            medium: target.medium,
            strength: target.strength,
            look: target.look,
            lookStrength: target.lookStrength,
          },
        }
      : null
    return (
      heading('선택한 면 ' + faces.length + '개') +
      (sample
        ? touchSettings(context, controls, sample)
        : note('선택한 면에 채색 재료를 적용하고 재료 강도를 높여 주세요.'))
    )
  }
  if (s.faceSelection)
    return (
      heading('면 선택 중') + note('지우개는 도형 단위로 적용돼요. 선택 도구에서 도형을 선택하세요.')
    )
  return heading('선택한 도형 ' + s.ids.size + '개만 지우기') + eraserSettings(context, controls)
}
