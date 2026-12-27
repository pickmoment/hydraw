import { partAt } from '../../scene/part-groups.js'
import { icon } from '../icons.js'
import { layerEditable } from '../../scene/hierarchy.js'
import { bounds, values, matrix } from '../../scene/index.js'
import { touchSettings } from './touch.js'
import { washPanel } from '../../watercolor/panel.js'
import { fillSettings } from './fill.js'
import { textSettings, textTransform } from './text.js'
import { isPen } from '../../scene/source.js'
import { cutOptions, eraserSettings } from './eraser.js'
import { nodeOptions, reduceOptions } from './nodes.js'
import { shapeActions } from './shapes.js'
import { penSettings, dividerSnapOption, sketchSettings } from './pen.js'
import { penPresets } from '../../geometry/pen-style.js'
import { orderDirections, objectSelection } from '../../scene/selection.js'
import { canWarp } from '../../scene/warp.js'
import { geometryFields } from './geometry.js'
import { selectionOptions, selectionTool } from './selected-paint.js'

export function symmetryPanel(
  { state: s, input, close, notify },
  { segment, range, note, cmd, row, reopen, $ },
) {
  let body = segment({ off: '끔', on: '켬' }, s.sym ? 'on' : 'off', (k) => {
    s.sym = k === 'on'
    input.overlay()
  })
  if (!s.sym) return body + note('중심과 각도를 정해 한 번에 여러 방향으로 그립니다.')
  const detail = () =>
    s.rays === 2
      ? '점선을 기준으로 반사합니다. 십자 표시를 끌어 중심을 옮기세요.'
      : '중심 둘레에 같은 간격으로 복제합니다. 각도는 안내선 방향을 바꿉니다.'
  body += range(
    '분할 수',
    s.rays,
    (v) => {
      s.rays = v
      $('.stack .small').textContent = detail()
      input.overlay()
    },
    2,
    16,
    '개',
  )
  body += range(
    '회전 각도',
    s.symAngle,
    (v) => {
      s.symAngle = v
      input.overlay()
    },
    0,
    180,
    '°',
  )
  body += row(
    [0, 45, 90, 135]
      .map((angle) =>
        cmd(
          angle + '°',
          () => {
            s.symAngle = angle
            reopen()
          },
          'soft grow',
        ),
      )
      .join(''),
  )
  body +=
    row(
      cmd(
        '기준점 지정',
        () => {
          s.hand = false
          s.picking = 'origin'
          close()
          notify('캔버스에서 대칭 기준점을 누르세요.')
        },
        'soft grow',
      ) +
        cmd(
          '가운데로',
          () => {
            s.symOrigin = null
            input.overlay()
          },
          'soft grow',
        ),
    ) + note(detail())
  return body
}

export function toolPanel(context, controls, selectionOverview) {
  const { tool, editingSelection, keys } = context.state
  if (tool === 'fill' || tool === 'touch') {
    const mode = (id, symbol, label) =>
      `<button data-action="paintMode:${id}" class="${tool === id ? 'active' : ''}" aria-pressed="${tool === id}" title="${label} (${keys[id]})">${icon(symbol, 16)}${label}</button>`
    const settings = editingSelection ? selectionTool : tool === 'fill' ? fillSettings : touchSettings
    return (
      '<div class="segment" role="group" aria-label="채색 도구">' +
      mode('fill', 'PaintBucket', '채우기') +
      mode('touch', 'Brush', '붓결') +
      '</div>' +
      settings(context, controls)
    )
  }
  if (editingSelection) return selectionTool(context, controls)
  switch (context.state.tool) {
    case 'pen':
      return penSettings(context, controls)
    case 'eraser':
      return eraserSettings(context, controls)
    case 'sketch':
      return sketchSettings(context, controls) + dividerSelectionControls(context.state)
    case 'wash':
      return washPanel(context, controls)
    case 'text':
      return textSettings(context, controls)
    default:
      const item = context.selected()
      const { state: s, input } = context
      if (s.dividerSelection.length) return dividerOptions(item, context, controls)
      if (s.faceSelection) return selectionOptions(context, controls, [])
      const { items, count } = objectSelection(s)
      if (s.mode === 'warp') return transformModes(items, context, controls)
      const overview = selectionOverview
        ? selectionOverview(controls, items)
        : items.length && s.mode === 'move'
          ? controls.advanced('selection-size', geometryFields(items, true), '위치와 크기 (px)')
          : ''
      if (s.mode === 'cuts' && item?.cuts?.length)
        return overview + cutOptions(item, context, controls) + reduceOptions(items, context, controls)
      const editCut =
        item?.cuts?.length && s.mode === 'move'
          ? controls.cmd(
              '지운 영역 편집',
              () => {
                s.mode = 'cuts'
                s.cutIndex = item.cuts.length - 1
                input.overlay()
                controls.reopen()
              },
              'soft',
            )
          : ''
      const commands = s.mode === 'move' ? selectionCommands(context, controls, items) : ''
      const scope =
        s.mode === 'move'
          ? selectionScope(context, controls) + selectionOptions(context, controls, items)
          : ''
      const order = orderControls(s, items)
      const actions = scope + commands + order
      if (item?.text) return overview + actions + editCut + textTransform(context, controls)
      const settings =
        transformModes(items, context, controls) +
        transformSettings(context, controls, item, actions, count)
      if ((item && s.mode === 'nodes') || s.ids.size > 1)
        return overview + settings + reduceOptions(items, context, controls)
      return (
        overview +
        editCut +
        settings +
        (item && s.mode === 'move' ? shapeActions(item, context, controls) : '')
      )
  }
}

function orderControls(s, items) {
  if (!items.length) return ''
  const { forward, backward } = orderDirections({ layers: [s.currentLayer] }, items)
  const button = (direction, symbol, label, shortcut, enabled) =>
    `<button class="soft" data-action="order:${direction}" title="${label} (${shortcut})" ${enabled ? '' : 'disabled'}>${icon(symbol, 15)}${label}</button>`
  return (
    '<section class="order-controls" aria-label="겹침 순서"><div class="line"><h3>겹침 순서</h3><small>같은 레이어 안에서</small></div>' +
    button('front', 'BringToFront', '맨 앞으로', 'Ctrl+Shift+]', forward) +
    button('forward', 'ArrowUp', '한 단계 앞으로', 'Ctrl+]', forward) +
    button('back', 'SendToBack', '맨 뒤로', 'Ctrl+Shift+[', backward) +
    button('backward', 'ArrowDown', '한 단계 뒤로', 'Ctrl+[', backward) +
    '</section>'
  )
}

function selectionCommands({ state: s }, { row }, items = []) {
  const copy = '<button class="soft grow" data-action="copy" title="복사 (Ctrl+C)">복사</button>'
  const paste = `<button class="soft grow" data-action="paste" title="붙여넣기 (Ctrl+V)" ${s.clipboard ? '' : 'disabled'}>붙여넣기</button>`
  const here = s.clipboard
    ? '<button class="soft grow" data-action="paste:here" title="제자리에 붙여넣기 (Ctrl+Shift+V)">제자리에 붙여넣기</button>'
    : ''
  if (!s.ids.size && !s.dividerSelection.length) return s.clipboard ? row(paste + here) : ''
  const convert = items.some(isPen)
    ? '<button class="soft" data-action="penToDividers">중심선을 밑그림으로 복사</button>'
    : ''
  const transfer =
    '<button class="soft grow" data-action="transfer">' + icon('Layers', 15) + '다른 레이어로</button>'
  return (
    '<section class="selection-actions"><h3>복사 및 이동</h3>' +
    row(copy + paste) +
    row(transfer + here) +
    convert +
    '</section>'
  )
}

function alignmentOptions(count) {
  if (count < 2) return ''
  const button = (action, label, disabled = false) =>
    `<button data-action="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`
  return (
    '<h3>선택 영역에 정렬</h3><div class="pen-kinds">' +
    button('align:left', '왼쪽') +
    button('align:center', '가로 중앙') +
    button('align:right', '오른쪽') +
    button('align:top', '위쪽') +
    button('align:middle', '세로 중앙') +
    button('align:bottom', '아래쪽') +
    '</div><div class="segment">' +
    button('distribute:x', '가로 간격 균등', count < 3) +
    button('distribute:y', '세로 간격 균등', count < 3) +
    '</div>'
  )
}

export function dividerSelectionControls(s) {
  if (!s.showDividers || !s.currentLayer.dividers?.length || !layerEditable(s.currentLayer)) return ''
  return (
    '<button class="soft" data-action="dividerBox">밑그림 선 영역 선택</button>' +
    '<button class="soft" data-action="selectDividers">밑그림 선 전체 선택</button>'
  )
}

function transformModes(items, { state: s, input }, { segment, note }) {
  if (!items.length || items.some((i) => i.raster || i.text)) return ''
  const modes = { move: '이동' }
  if (canWarp(items)) modes.warp = '뒤틀기'
  if (items.length === 1) modes.nodes = '노드 편집'
  const buttons = segment(modes, s.mode, (mode) => {
    s.mode = mode
    s.picking = s.hand = false
    input.overlay()
  })
  return (
    buttons +
    (s.mode === 'warp'
      ? note(
          '네모를 끌면 모서리가 움직이고, 동그라미를 끌면 변이 휘어요. 크기 조절과 회전은 이동 모드에서 할 수 있어요.',
        )
      : '')
  )
}

function dividerOptions(item, context, controls) {
  const { state: s } = context
  const { note, row } = controls
  const group = partAt(s.currentLayer, s.dividerSelection[0].index)
  const whole =
    group &&
    group.indices.length === s.dividerSelection.length &&
    s.dividerSelection.every((i) => group.indices.includes(i.index))
  const name = whole && '내 부품'
  const heading =
    (item
      ? `<h3>${name || '밑그림 선 ' + (item.index + 1)}</h3>`
      : `<h3>${name ? name + ' · ' : ''}밑그림 선 ${s.dividerSelection.length}개 선택</h3>`) +
    transformModes(s.dividerSelection, context, controls)
  if (s.mode === 'warp') return heading
  return (
    heading +
    note(
      s.mode === 'move'
        ? '선택 테두리 안의 빈 곳을 끌어도 선이 함께 움직여요. 모서리로 크기를, 위쪽 점으로 회전을 조절하세요.'
        : '점선을 끌면 선 전체가 이동해요. 노드를 끌어 모양을 바꿔도 이미 칠한 면은 유지됩니다.',
    ) +
    '<button class="soft" data-action="parts">내 부품</button>' +
    row(
      '<button class="soft grow" data-action="partEdit:x">좌우 반전</button><button class="soft grow" data-action="partEdit:y">상하 반전</button>',
    ) +
    (s.dividerSelection.length > 1
      ? whole
        ? '<button class="soft" data-action="partEdit:ungroup">묶음 풀기</button>'
        : '<button class="soft" data-action="partEdit:group">부품으로 묶기</button>'
      : '') +
    '<button class="soft" data-action="traceDividers">' +
    icon('Pencil', 16) +
    '선택한 선 따라 그리기</button>' +
    note(`${penPresets[s.pen.tip].label} · ${s.pen.size}px · 현재 색상으로 그려요.`) +
    '<details class="advanced-settings"><summary>겹친 선 정리</summary>' +
    note(
      '선택한 윤곽 안쪽의 다른 밑그림 선을 잘라 내거나 여러 윤곽을 합쳐요. 같은 레이어에만 적용돼요.',
    ) +
    '<button class="soft" data-action="partEdit:trim">안쪽의 다른 선 지우기</button>' +
    (s.dividerSelection.length > 1
      ? '<button class="soft" data-action="partEdit:union">외곽선 합치기</button>'
      : '') +
    '</details>' +
    dividerSnapOption(context, controls) +
    '<button class="soft" data-action="alignEndpoints">선택한 선 끝점 맞추기</button>' +
    note('화면에서 9px 이내인 끝점을 가까운 노드나 선에 맞춰요.') +
    '<button class="soft" data-action="saveSketchElement" aria-haspopup="dialog">내 부품에 저장</button>' +
    row(
      '<button class="soft grow" data-action="duplicate">' +
        icon('Copy', 16) +
        '복제</button>' +
        '<button class="soft danger grow" data-action="removeDivider">' +
        icon('Trash2', 16) +
        '밑그림 선 삭제</button>',
    ) +
    (s.mode === 'nodes'
      ? nodeOptions(item, context, controls) + reduceOptions(s.dividerSelection, context, controls)
      : selectionCommands(context, controls))
  )
}

function selectionScope({ state, preference }, { checkbox }) {
  const check = checkbox(state.selectAllLayers, (value) => preference('selectAllLayers', value))
  return `<label class="line option" title="도형을 누르면 해당 레이어로 전환해요. 영역 선택과 Shift 선택은 현재 레이어에만 적용돼요.">모든 레이어에서 선택${check}</label>`
}

function transformSettings(context, controls, i, actions, count) {
  const { state: s, paint, commit, btn } = context
  const { range, row, ico, cmd, note, reopen } = controls
  const snap = () =>
    cmd(
      icon('Magnet', 16) + '격자 맞춤 · ' + (s.snap ? '켬' : '끔'),
      () => {
        s.snap = !s.snap
        reopen()
      },
      s.snap ? 'active' : 'soft',
    )
  if (s.ids.size > 1)
    return (
      actions +
      alignmentOptions(count) +
      snap() +
      note(
        '선택한 ' +
          s.ids.size +
          '개를 함께 옮기려면 선택 테두리 안을 드래그하세요. 빈 곳에서도 옮길 수 있어요. Shift를 누르고 클릭하면 선택을 추가하거나 해제할 수 있어요.',
      )
    )
  if (!i)
    return (
      actions +
      '<button class="soft" data-action="selectAll">전체 선택</button>' +
      '<button class="soft" data-action="parts">' +
      icon('PencilRuler', 16) +
      '내 부품 열기</button>' +
      note(
        '도형을 눌러 선택하세요. 현재 레이어에서 여러 개를 선택하려면 빈 곳에서 드래그하거나 Shift를 누른 채 클릭하세요.',
      )
    )
  let body = i.raster
    ? note(
        i.wash
          ? '화실에서 칠한 그림의 위치, 크기와 회전을 조절할 수 있어요.'
          : '밑그림의 위치, 크기와 회전을 조절할 수 있어요.',
      )
    : ''
  if (s.mode === 'nodes') return body + nodeOptions(i, context, controls) + actions
  body += actions
  if (isPen(i)) body += penSettings(context, controls, i)
  if (i.stroke && i.stroke !== 'none')
    body += range(
      '윤곽선 굵기',
      i.width,
      (v) => {
        i.width = v
        paint()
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
  body += snap()
  body += note('모서리로 크기 조절, 위쪽 점으로 회전합니다. Shift를 누르면 가로세로를 따로 조절합니다.')
  return body
}
