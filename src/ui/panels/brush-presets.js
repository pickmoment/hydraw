import { validPenSettings } from '../../geometry/pen-style.js'
import { escape } from '../../shared/escape.js'

const key = 'hydraw-brush-presets'

function valid({ name, pen }) {
  return (
    typeof name === 'string' &&
    name.length > 0 &&
    pen &&
    ['free', 'line', 'bezier'].includes(pen.penMode) &&
    validPenSettings(pen)
  )
}

export function brushPresets({ state, input, notify }, { $, cmd, row, ico, reopen }) {
  let saved = []
  try {
    const list = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(list)) saved = list.filter((entry) => entry && valid(entry))
  } catch {}
  function write(list) {
    try {
      localStorage.setItem(key, JSON.stringify(list))
    } catch {
      notify('이 브라우저에 펜 설정을 저장하지 못했어요.')
      return
    }
    reopen()
  }
  const save = () => {
    const field = $('#brush-name')
    const name = field.value.trim()
    if (!name || saved.some((entry) => entry.name === name)) {
      field.focus()
      return notify(name ? '다른 이름을 사용하세요.' : '프리셋 이름을 입력하세요.')
    }
    write([{ name, pen: state.pen }, ...saved])
  }
  const entries = saved
    .map(({ name, pen }, index) =>
      row(
        cmd(
          escape(name) + ' · ' + pen.size + ' px',
          () => {
            if (state.curve) input.curve.finish()
            state.pen = structuredClone(pen)
            input.updateDrawingCursor()
            reopen()
          },
          'soft grow',
          '프리셋 적용 · ' + escape(name),
        ) +
          ico('Trash2', '프리셋 삭제 · ' + escape(name), () =>
            write(saved.filter((_, i) => i !== index)),
          ),
      ),
    )
    .join('')
  return `<details class="advanced-settings brush-library"${$('.brush-library')?.open ? ' open' : ''}>
    <summary>내 펜 프리셋${saved.length ? ' · ' + saved.length : ''}</summary>
    <div class="stack">${row(
      '<input id="brush-name" aria-label="프리셋 이름" maxlength="24" placeholder="프리셋 이름">' +
        cmd('저장', save, 'soft', '현재 펜 저장'),
    )}${entries}</div>
  </details>`
}
