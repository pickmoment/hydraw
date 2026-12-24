import { icon } from '../icons.js'
import { createControls } from './controls.js'
import { escape as esc } from '../../shared/escape.js'
import { pickerHex } from '../../scene/gradient.js'

const storageKey = 'hydraw-palettes'
const presets = [
  {
    name: '봄날',
    colors: ['#343157', '#A295DE', '#8FB4D8', '#95C3A0', '#FEC552', '#F18071', '#FFF7EB'],
  },
  {
    name: '햇살',
    colors: ['#29303B', '#FF929D', '#FFCE48', '#73C7F4', '#4DC6A1', '#AFE475', '#FFFCF5'],
  },
  {
    name: '노을',
    colors: ['#35354F', '#FFBD73', '#FF8E57', '#EFA3BD', '#C6E9FF', '#A7A8F5', '#F8F4FF'],
  },
]

function readPalettes() {
  const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
  return saved.filter(
    (p) =>
      typeof p?.name === 'string' &&
      p.name.trim() &&
      Array.isArray(p.colors) &&
      p.colors.length &&
      p.colors.every((c) => typeof c === 'string' && CSS.supports('color', c)),
  )
}

function strip(colors) {
  return (
    '<span class="palette-strip">' +
    colors.map((c) => `<i style="background:${esc(c)}"></i>`).join('') +
    '</span>'
  )
}

export function managePalettes({ state, modal, dialog, commit, update }) {
  dialog('팔레트 관리', '<div class="palette-manager stack"></div>')
  const root = modal.querySelector('.palette-manager')
  let saved = []
  let error = ''
  try {
    saved = readPalettes()
  } catch {
    error = '이 브라우저에서 저장한 팔레트를 읽을 수 없어요.'
  }
  // The document stores colors in reverse toolbar order. The library uses visual order.
  let colors = [...state.doc.palette].reverse()
  let selected = Math.max(0, colors.indexOf(state.color))
  let draftName = ''
  let editing = null

  function apply(next, index = 0) {
    colors = next
    selected = index
    state.doc.palette = [...next].reverse()
    commit()
    update()
    render()
    root.querySelector('.palette-editor [aria-pressed="true"]')?.focus({ preventScroll: true })
  }

  function store(next) {
    try {
      if (JSON.stringify(readPalettes()) !== JSON.stringify(saved)) {
        root.querySelector('[role=alert]').textContent =
          '다른 창에서 목록이 바뀌었어요. 팔레트 관리를 다시 열어 주세요.'
        return
      }
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      root.querySelector('[role=alert]').textContent =
        '팔레트를 저장할 수 없어요. 브라우저 저장 공간을 확인해 주세요.'
      return
    }
    saved = next
    editing = null
    draftName = ''
    render()
  }

  function saveName(input, entry) {
    if (error || !colors.length) return
    const name = input.value.trim()
    if (!name || saved.some((p) => p !== entry && p.name === name)) {
      input.setCustomValidity(name ? '이미 사용 중인 이름이에요.' : '팔레트 이름을 입력하세요.')
      input.reportValidity()
      return
    }
    store(entry ? saved.map((p) => (p === entry ? { ...p, name } : p)) : [{ name, colors }, ...saved])
  }

  function render() {
    const { cmd, ico, bind, $ } = createControls(root, render)
    const move = (dir) => {
      const next = [...colors]
      const target = selected + dir
      next.splice(target, 0, ...next.splice(selected, 1))
      apply(next, target)
    }
    const select = (index) => {
      selected = index
      render()
      $('.palette-editor [aria-pressed=true]').focus({ preventScroll: true })
    }
    const edit = (entry, mode) => {
      editing = mode ? { entry, mode } : null
      render()
      if (mode === 'rename') $('#palette-rename').select()
      else if (mode) $('.palette-confirm button').focus()
    }
    const row = (entry, preset = false) => {
      const { name, colors: values } = entry
      const label = esc(name)
      const active =
        values.length === colors.length &&
        values.every((c, i) => c.toLowerCase() === colors[i].toLowerCase())
      const load = cmd(
        `<span>${label}${active ? icon('Check', 14) : ''}</span>` + strip(values),
        () => {
          apply(values)
          modal.close()
        },
        'palette-load',
        label + ' 불러오기',
        false,
        active,
      )
      if (preset) return load
      const tools =
        ico('Save', label + ' 덮어쓰기', () => edit(entry, 'overwrite'), active || !colors.length) +
        ico('Pencil', label + ' 이름 변경', () => edit(entry, 'rename')) +
        ico('Trash2', label + ' 삭제', () => edit(entry, 'delete'))
      if (editing?.entry !== entry) return '<div class="palette-row">' + load + tools + '</div>'
      const cancel = cmd('취소', () => edit(null), 'soft')
      if (editing.mode === 'rename')
        return (
          `<div class="row"><input id="palette-rename" aria-label="새 팔레트 이름" maxlength="40" value="${label}">` +
          cancel +
          cmd('변경', () => saveName($('#palette-rename'), entry), 'primary') +
          '</div>'
        )
      const remove = editing.mode === 'delete'
      return (
        '<div class="palette-confirm row"><span class="grow">' +
        label +
        (remove ? ' 팔레트를 삭제할까요?' : ' 팔레트를 현재 색으로 덮어쓸까요?') +
        '</span>' +
        cancel +
        cmd(
          remove ? '삭제' : '덮어쓰기',
          () =>
            store(
              remove
                ? saved.filter((p) => p !== entry)
                : saved.map((p) => (p === entry ? { name, colors } : p)),
            ),
          remove ? 'danger soft' : 'primary',
        ) +
        '</div>'
      )
    }

    root.innerHTML =
      '<div class="line"><h3>현재 그림의 팔레트</h3>' +
      cmd(
        icon('Plus', 15) + `<i style="background:${esc(state.color)}"></i>현재 색 추가`,
        () => apply([...colors, state.color], colors.length),
        'soft palette-add',
      ) +
      '</div>' +
      '<div class="palette-editor">' +
      colors
        .map((c, i) =>
          cmd(
            `<i style="background:${esc(c)}"></i>`,
            () => select(i),
            '',
            esc(i + 1 + '번 색 ' + c),
            false,
            i === selected,
          ),
        )
        .join('') +
      '</div>' +
      (colors.length
        ? '<div class="row palette-adjust">' +
          `<label class="grow"><input type="color" aria-label="선택한 칸 색상" value="${pickerHex(colors[selected])}">${pickerHex(colors[selected]).toUpperCase()}</label>` +
          ico('ArrowLeft', '왼쪽으로 이동', () => move(-1), selected === 0) +
          ico('ArrowRight', '오른쪽으로 이동', () => move(1), selected === colors.length - 1) +
          ico(
            'Trash2',
            '선택한 칸 삭제',
            () =>
              apply(
                colors.filter((c, i) => i !== selected),
                Math.max(0, selected - 1),
              ),
            colors.length === 1,
          ) +
          '</div>'
        : '') +
      `<div class="row"><input id="palette-name" aria-label="팔레트 이름" placeholder="새 팔레트 이름" maxlength="40" value="${esc(draftName)}">` +
      cmd(
        '저장',
        () => saveName($('#palette-name')),
        'primary',
        '현재 팔레트 저장',
        !colors.length || !!error,
      ) +
      '</div>' +
      `<p role="alert">${error}</p><div class="rule"></div>
        <div class="line"><h3>내 팔레트</h3><small>이 브라우저에 저장</small></div>` +
      (saved.length
        ? '<div class="saved-palettes">' + saved.map((entry) => row(entry)).join('') + '</div>'
        : '<p class="small">팔레트에 이름을 붙여 저장하면 다른 그림에서도 불러올 수 있어요.</p>') +
      '<h3>추천 팔레트</h3><div class="preset-palettes">' +
      presets.map((entry) => row(entry, true)).join('') +
      '</div>'
    bind()
    const well = $('input[type=color]')
    if (well) well.onchange = () => apply(colors.with(selected, well.value), selected)
    for (const field of root.querySelectorAll('input:not([type=color])')) {
      field.oninput = () => {
        field.setCustomValidity('')
        if (field.id === 'palette-name') draftName = field.value
      }
      field.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing)
          saveName(field, field.id === 'palette-name' ? null : editing.entry)
      }
    }
  }
  render()
}
