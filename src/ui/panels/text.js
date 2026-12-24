import { icon } from '../icons.js'
import { escape as esc } from '../../shared/escape.js'
import { id, layer } from '../../scene/index.js'
import { vectorPieces } from '../../text/model.js'
import { replaceObject } from '../../scene/path-operations.js'
import { listFonts, importFont } from '../../text/fonts.js'

function preferences(key) {
  try {
    const value = JSON.parse(localStorage.getItem('hydraw-font-' + key))
    if (Array.isArray(value)) return value.filter((id) => typeof id === 'string')
  } catch {}
  return []
}

function save(key, value) {
  try {
    localStorage.setItem('hydraw-font-' + key, JSON.stringify(value))
  } catch {}
}

const favorites = new Set(preferences('stars'))
let recent = preferences('recent')
const weightLabel = { 400: '보통', 500: '중간', 700: '굵게', 900: '아주 굵게' }

export function textSettings({ state: s, input }, { cmd, note, range, segment, sel, row, advanced }) {
  const t = s.text
  const original =
    s.editingTextId && s.doc.layers.flatMap((l) => l.items).find((i) => i.id === s.editingTextId)
  const font = listFonts().find((f) => f.id === t.fontId)
  const change = (key, value) => {
    t[key] = value
    input.text.refresh()
  }
  const weightOptions = Object.fromEntries(
    (font?.weights ?? [t.weight]).map((w) => [w, w + ' ' + (weightLabel[w] ?? '')]),
  )
  return `
    ${original?.patches || original?.contourFills ? note('문구나 글꼴을 바꾸면 부분 채색이 초기화될 수 있어요. 취소하면 원본이 유지돼요.') : ''}
    <details class="font-picker">
      <summary>${icon('Type', 17)}<span>${esc(font?.name ?? '글꼴을 다시 선택하세요')}</span>${icon('ChevronDown', 16)}</summary>
      <div class="font-library">
        <input type="search" aria-label="글꼴 검색" placeholder="글꼴 이름 또는 스타일 검색">
        <select aria-label="글꼴 분류"></select>
        <div class="font-list"></div>
        <div class="row">
          <input hidden type="file" accept=".ttf,.otf,.woff,.woff2" aria-label="글꼴 파일">
          <button class="soft grow" data-import>${icon('Upload', 15)}파일 추가</button>
          ${window.queryLocalFonts ? '<button class="soft grow" data-installed>' + icon('Monitor', 15) + '기기 글꼴</button>' : ''}
        </div>
        ${note('웹 글꼴은 선택할 때 Google Fonts에서 받아요. 내 글꼴은 이 브라우저에만 보관해요.')}
      </div>
    </details>
    <div class="row text-values"><label>크기 (px)<input type="number" aria-label="글자 크기" min="1" max="1024" value="${t.size}"></label>
      <label>굵기${sel('글자 굵기', weightOptions, String(t.weight), (v) => change('weight', Number(v)))}</label></div>
    <div role="group" aria-label="문단 정렬">${segment({ left: '왼쪽', center: '가운데', right: '오른쪽' }, t.align, (v) => change('align', v))}</div>
    ${advanced(
      'text-properties',
      range('자간', t.spacing, (v) => change('spacing', v), -10, 60, ' px') +
        range('행간', t.lineHeight * 100, (v) => change('lineHeight', v / 100), 80, 260, '%') +
        (t.boxWidth
          ? range(
              '상자 너비',
              t.boxWidth,
              (v) => change('boxWidth', v),
              1,
              Math.max(s.doc.width, Math.ceil(t.boxWidth)),
              ' px',
            )
          : ''),
      t.boxWidth ? '자간 · 행간 · 상자 너비' : '자간 · 행간',
    )}
    ${
      input.text.active
        ? row(
            cmd('취소', () => input.text.cancel(), 'soft') +
              cmd(icon('Check', 16) + '입력 완료', () => input.text.finish(), 'primary grow'),
          ) + note('Enter로 줄을 바꾸고 Ctrl + Enter로 확정해요.')
        : note('캔버스를 누르면 글자를 써요. 드래그하면 폭이 고정된 상자를 만들어요.')
    }
  `
}

export function bindTextPanel({ state: s, input, dock, notify }, { $, reopen }) {
  if (s.tool !== 'text') return
  const picker = $('.font-picker')
  const size = $('input[aria-label="글자 크기"]')
  size.oninput = () => {
    if (size.value && size.validity.valid) {
      s.text.size = Number(size.value)
      dock()
      input.text.refresh()
    }
  }
  size.onchange = () => {
    size.value = s.text.size
  }
  const filter = $('select[aria-label="글꼴 분류"]')
  const search = $('input[type=search]')
  const list = $('.font-list')
  const file = $('input[type=file]')
  const fonts = listFonts()
  const samples = fonts.filter((f) => f.source === 'web')
  let installed = []
  for (const name of [
    '전체',
    '즐겨찾기',
    '최근 사용',
    '기본 제공',
    ...new Set(fonts.map((f) => f.category)),
  ])
    filter.add(new Option(name, name))
  function select(font) {
    if (!picker.isConnected || !font) return
    const t = s.text
    t.fontId = font.id
    t.weight = font.weights.reduce((best, w) =>
      Math.abs(w - t.weight) < Math.abs(best - t.weight) ? w : best,
    )
    recent = [font.id, ...recent.filter((id) => id !== font.id)].slice(0, 12)
    save('recent', recent)
    input.text.refresh()
    reopen()
  }
  async function add(getFile) {
    try {
      const fontId = await importFont(await getFile())
      select(listFonts().find((f) => f.id === fontId))
    } catch (error) {
      notify(error.message || '글꼴 파일을 읽지 못했어요.')
    }
  }
  function render() {
    const category = filter.value
    const query = search.value.trim().toLowerCase()
    let available = category === '기기 글꼴' ? installed : fonts
    if (category === '최근 사용')
      available = recent.map((id) => fonts.find((f) => f.id === id)).filter(Boolean)
    const visible = available.filter((f) => {
      if (category === '즐겨찾기' && !favorites.has(f.id)) return false
      if (category === '기본 제공' && f.source !== 'builtin') return false
      if (!['전체', '최근 사용', '즐겨찾기', '기본 제공'].includes(category) && category !== f.category)
        return false
      return [f.name, f.family, f.category, f.id].join(' ').toLowerCase().includes(query)
    })
    list.replaceChildren()
    list.scrollTop = 0
    if (!visible.length) list.textContent = '해당하는 글꼴이 없어요.'
    for (const f of visible) {
      const row = document.createElement('div')
      row.className = 'row'
      const choice = document.createElement('button')
      choice.className = 'font-name' + (s.text.fontId === f.id ? ' active' : '')
      choice.title = f.name
      choice.innerHTML =
        '<span>' +
        esc(f.name) +
        '</span><small>' +
        esc(f.source === 'web' ? '웹' : f.source === 'builtin' ? '기본' : '내 글꼴') +
        '</small>'
      if (f.source === 'builtin' || f.source === 'web') {
        const sample = document.createElement('i')
        sample.setAttribute('aria-hidden', 'true')
        if (f.source === 'web') {
          sample.className = 'font-swatch'
          sample.style.backgroundPositionY = -32 * samples.indexOf(f) + 'px'
        } else {
          sample.style.fontFamily = '"' + f.family + '"'
          sample.textContent = f.id === 'noto' ? '가나' : 'Aa'
        }
        choice.prepend(sample)
      }
      choice.onclick = () =>
        f.handle ? add(async () => new File([await f.handle.blob()], f.name + '.ttf')) : select(f)
      row.append(choice)
      if (!f.handle) {
        const star = document.createElement('button')
        star.innerHTML = icon('Star', 16)
        star.setAttribute('aria-label', f.name + ' 즐겨찾기')
        star.setAttribute('aria-pressed', favorites.has(f.id))
        star.onclick = () => {
          if (favorites.has(f.id)) favorites.delete(f.id)
          else favorites.add(f.id)
          save('stars', [...favorites])
          if (category === '즐겨찾기') row.remove()
          star.setAttribute('aria-pressed', favorites.has(f.id))
        }
        row.append(star)
      }
      list.append(row)
    }
  }
  picker.ontoggle = () => {
    if (picker.open) render()
  }
  filter.onchange = search.oninput = render
  $('[data-import]').onclick = () => file.click()
  file.onchange = () => {
    const chosen = file.files[0]
    file.value = ''
    if (chosen) add(() => chosen)
  }
  const device = $('[data-installed]')
  if (device)
    device.onclick = async () => {
      try {
        const results = await window.queryLocalFonts()
        if (!results.length) throw Error()
        installed = results.map((handle) => ({ handle, name: handle.fullName, category: '기기 글꼴' }))
        if (!filter.querySelector('option[value="기기 글꼴"]'))
          filter.add(new Option('기기 글꼴', '기기 글꼴'))
        filter.value = '기기 글꼴'
        search.value = ''
        render()
      } catch {
        notify('기기 글꼴을 열지 못했어요. 글꼴 파일을 직접 추가할 수 있어요.')
      }
    }
}

export function textTransform(
  { state: s, input, selected, commit, btn, notify },
  { cmd, row, rule, checkbox, segment, note, reopen },
) {
  const item = selected()
  const convert = () => {
    const pieces = vectorPieces(item, s.splitText)
    if (!replaceObject(s, item, pieces)) return
    if (s.keepText) {
      const original = layer('텍스트 원본', 'custom', [{ ...structuredClone(item), id: id() }])
      original.visible = false
      s.doc.layers.push(original)
    }
    commit()
    reopen()
    notify(
      s.keepText
        ? '숨긴 레이어에 원본을 보관했어요.'
        : '벡터 도형으로 변환했어요. 실행 취소로 복원할 수 있어요.',
    )
  }
  return (
    `<strong class="text-sample">${esc(item.text.value)}</strong>` +
    row(
      cmd(icon('Pencil', 16) + '텍스트 편집', () => input.text.edit(item), 'soft grow') +
        btn('duplicate', 'Copy', '복제') +
        btn('delete', 'Trash2', '삭제', 'danger'),
    ) +
    rule +
    '<h3>벡터로 변환</h3>' +
    segment(
      { one: '한 도형으로', split: '글자별로 분리' },
      s.splitText ? 'split' : 'one',
      (v) => (s.splitText = v === 'split'),
    ) +
    '<label class="row">' +
    checkbox(s.keepText, (v) => (s.keepText = v)) +
    '원본을 숨긴 레이어에 보관</label>' +
    cmd(icon('Scissors', 16) + '벡터로 변환', convert, 'primary') +
    note(
      s.splitText
        ? '한 글자씩 선택해 옮길 수 있어요. 채우기로 떨어진 획을 따로 칠할 수 있어요.'
        : '전체를 한 도형으로 옮길 수 있어요. 채우기로는 연결된 부분만 칠해요.',
    )
  )
}
