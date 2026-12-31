import { maxFrames } from './model.js'
import { stepFrame } from './easing.js'
import { easingField, bindEasing } from './easing-editor.js'
import { canTween, entrances, itemBounds } from './node-motion.js'

export function openNodeMotion(context, track, index, fps, save) {
  const { state, dialog, notify, tool, update } = context
  const i = track.findLastIndex((cel) => cel.index <= index)
  const current = track[i]
  const next = track[i + 1]
  const limit = (next?.index ?? maxFrames) - index - 1
  const items = state.currentLayer.items.filter(canTween)
  const blank = !state.currentLayer.items.length
  const selected = items.find((item) => item.id === state.selected) ?? (items.length === 1 && items[0])
  const editNodes = selected && !selected.groups?.length
  const spans = []
  function addSpan(a, b) {
    if (!b) return
    const from = a?.index ?? 0
    if (!b.nodeEase && (b.index - from < 2 || !b.items.length)) return
    spans.push({
      label: `${from + 1} → ${b.index + 1}프레임 · ${b.nodeEase ? '모션 수정' : '기존 셀 연결'}`,
      from,
      to: b.index,
      mode: b.nodeEase,
      entrance: b.nodeEase ? (b.entrance ?? 'cut') : 'fade',
    })
  }
  addSpan(current, next)
  if (current?.index === index) addSpan(track[i - 1], current)
  if (limit >= 2 && !next?.nodeEase)
    spans.push({
      label: `${index + 1}프레임에서 ${blank ? '빈 셀로 시작' : '새로 복제'}`,
      copy: true,
      from: index,
    })
  if (!spans.length) return notify('다음 셀까지 두 프레임 이상 비워 주세요.')

  const modal = dialog(
    '노드 모션',
    `<form class="stack node-motion">
    <label>구간<select name="span">${spans.map(({ label }, i) => `<option value="${i}">${label}</option>`).join('')}</select></label>
    <label>몇 프레임 뒤에 끝 셀을 만들까요?<input name="gap" type="number" min="2" max="${limit}" value="${Math.min(limit, Math.round(fps / 2))}" required></label>
    <output class="small" aria-live="polite"></output>
    ${easingField('mode', '속도 스타일')}
    <label>새 요소 등장 방식<select name="entrance">${Object.entries(entrances)
      .map(([key, title]) => `<option value="${key}">${title}</option>`)
      .join('')}</select></label>
    <label class="node-edit-choice"><input type="checkbox" name="nodes" checked>복제 후 노드 편집</label>
    <p class="small">끝 셀에서 그림을 옮기거나 노드를 조정하세요. 새로 그린 요소도 같은 속도 곡선으로 나타나요.</p>
    <div class="row"><button type="button" class="soft" data-action="dismiss">취소</button><button class="primary"></button></div>
  </form>`,
  )
  const form = modal.querySelector('form')
  const { span, gap, mode, entrance, nodes, stepAt } = form.elements
  if (editNodes && state.mode !== 'nodes') {
    const { x, y, w, h } = itemBounds(selected)
    if (x + w <= 0 || y + h <= 0 || x >= state.doc.width || y >= state.doc.height) nodes.checked = false
  }
  const timing = bindEasing(mode, Math.max(1, Math.round(state.doc.height / 6)))
  const chosen = () => spans[span.selectedIndex]
  function describe() {
    const { from, to, copy } = chosen()
    const end = copy ? from + gap.valueAsNumber : to
    const frames = end - from
    const instant = mode.value === 'step' && stepAt.validity.valid
    const detail = instant
      ? `${1 + stepFrame(from, end, timing.read().at)}프레임에 순간 이동`
      : `중간 ${frames - 1}장 · ${+(frames / fps).toFixed(2)}초`
    form.querySelector('output').textContent =
      copy && !gap.validity.valid
        ? `2~${limit} 사이의 정수를 입력하세요.`
        : `${from + 1} → ${end + 1}프레임 · ${detail}`
  }
  span.onchange = () => {
    const choice = chosen()
    gap.parentElement.hidden = gap.disabled = !choice.copy
    mode.querySelector('[value=hold]').hidden = !!choice.copy
    timing.load(choice.mode ?? 'smooth')
    entrance.value = choice.entrance ?? 'fade'
    mode.oninput()
    nodes.parentElement.hidden = !choice.copy || !editNodes
    form.querySelector('.primary').textContent = choice.copy
      ? blank
        ? '끝 셀 만들기'
        : '복제하고 편집'
      : '적용'
  }
  gap.oninput = describe
  stepAt.addEventListener('input', describe)
  mode.oninput = () => {
    entrance.parentElement.hidden = entrance.disabled = ['hold', 'step'].includes(mode.value)
    form.querySelector('p').hidden = ['hold', 'step', 'jump'].includes(mode.value)
    describe()
  }
  span.onchange()
  form.onsubmit = (event) => {
    event.preventDefault()
    const { from, to, copy } = chosen()
    modal.close()
    save(from, copy ? from + gap.valueAsNumber : to, timing.read(), copy, entrance.value)
    if (!copy) return
    if (blank) {
      tool('pen')
      return notify('끝 셀에 새로 그리면 선택한 방식으로 나타나요.')
    }
    tool('transform')
    if (editNodes) {
      state.selected = selected.id
      if (nodes.checked) state.mode = 'nodes'
      update()
    }
    notify(
      editNodes && nodes.checked
        ? '복제한 셀에서 노드를 끌어 보세요.'
        : '그림을 끌어 옮기거나 두 번 눌러 노드를 편집하세요.',
    )
  }
}
