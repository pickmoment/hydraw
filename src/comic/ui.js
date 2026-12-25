import { icon } from '../ui/icons.js'
import { escape as esc } from '../shared/escape.js'
import { presets } from './model.js'
import { sampleScript } from './speech.js'

export const b = (cmd, label, symbol, cls = '', disabled = false) =>
  `<button type="button" data-cmd="${esc(cmd)}" title="${esc(label)}" class="${cls}" ${disabled ? 'disabled' : ''}>${symbol ? icon(symbol, 17) : ''}<span>${esc(label)}</span></button>`
export const field = (name, label, value, min, max) =>
  `<label>${label}<input data-key="${name}" type="${typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'checkbox' : value.startsWith('#') ? 'color' : 'text'}" ${value === true ? 'checked' : ''} value="${esc(typeof value === 'number' ? Math.round(value) : value)}" ${min != null ? 'min="' + min + '" max="' + max + '"' : ''}></label>`

export function popup(title, body, large = false) {
  const el = document.createElement('dialog')
  el.className = 'toon-pop' + (large ? ' toon-large' : '')
  el.setAttribute('aria-label', title)
  el.innerHTML =
    `<div class="toon-row"><h2>${esc(title)}</h2>${b('dismiss', '닫기', 'X', 'toon-icon')}</div>` + body
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-cmd="dismiss"]')) el.close()
  })
  el.onkeydown = (e) => e.stopPropagation()
  el.onclose = () => el.remove()
  document.body.append(el)
  el.showModal()
  return el
}

export function launcher(books, offline) {
  const el = popup(
    '만화 만들기',
    `
 <div class="toon-welcome">
 <section>
 <h3>새 작품</h3>
 <input aria-label="작품 제목" placeholder="작품 제목" maxlength="80" class="toon-title">
 <div class="toon-formats">${presets.map(([name, w, h, mode], i) => `<button data-format="${i}" aria-pressed="${!i}"><i style="aspect-ratio:${w}/${h};height:${w > h ? 18 : 29}px"></i><strong>${name}</strong><small>${mode ? '폭 800 · 세로 확장' : w + ' × ' + h}</small></button>`).join('')}</div>
 <div class="toon-web-width" hidden><label>웹툰 가로 폭 (px) <input aria-label="웹툰 가로 폭" type="number" min="320" max="4096" value="800"></label></div>
 <div class="toon-row">${b('demo', '4컷 예제로 시작', 'BookOpen', 'soft')}${b('new', '빈 작품 만들기', 'Plus', 'primary')}</div>
 </section>
 <section><h3>내 만화 <small>이 브라우저에 저장</small></h3>
 <div class="toon-books">${offline ? '<p>자동 저장을 사용할 수 없어요. 만화 파일로 저장해 주세요.</p>' : books.length ? books.map(({ title, width, height, mode, count }, i) => `<div class="toon-row"><button data-open="${i}"><strong>${esc(title) || '제목 없음'}</strong><small>${mode === 'scroll' ? '웹툰' : '페이지'} · ${count}장 · ${width} × ${height}</small></button>${b('remove:' + i, '작품 삭제', 'Trash2', 'toon-icon')}</div>`).join('') : '<p>첫 작품을 만들면 여기에서 이어 그릴 수 있어요.</p>'}</div>
 ${b('import', '만화 파일 열기', 'FolderOpen', 'soft')}
 </section></div>`,
    true,
  )
  let format = 0
  for (const button of el.querySelectorAll('[data-format]'))
    button.onclick = () => {
      format = +button.dataset.format
      for (const option of el.querySelectorAll('[data-format]'))
        option.setAttribute('aria-pressed', String(option === button))
      el.querySelector('.toon-web-width').hidden = presets[format][3] !== 'scroll'
    }
  el.getFormat = () => {
    const preset = presets[format].slice()
    if (preset[3] === 'scroll') {
      const input = el.querySelector('input[type=number]')
      if (!input.reportValidity() || !input.value) return
      preset[1] = input.valueAsNumber
      preset[2] = Math.min(4096, Math.round(preset[1] * 1.5))
    }
    return preset
  }
  return el
}

export function scriptDialog() {
  return popup(
    '대본으로 콘티 만들기',
    `<p>컷마다 # 번호를 적고 배경, 인물 이름과 대사, 표정, 자세, 효과를 한 줄씩 써 주세요. 보관함에 같은 이름의 캐릭터가 있으면 불러옵니다.</p>
 <textarea class="toon-script" aria-label="대본" maxlength="50000">${esc(sampleScript)}</textarea>
 <label><input type="checkbox" name="samples"> 보관함에 없는 인물과 배경은 예제 그림으로 채우기</label>
 <div class="toon-row"><select aria-label="콘티 구성"><option value="1">한 장에 한 컷</option><option value="4">한 장에 네 컷</option></select>${b('compose', '콘티 추가', 'Plus', 'primary')}</div>`,
  )
}

export const labels = {
  drawing: 'Hydraw 그림',
  actor: '캐릭터',
  bubble: '말풍선',
  sound: '효과음',
  effect: '효과',
  image: '그림',
  stroke: '펜 선',
  background: '배경',
}
export const itemLabel = (i) => i.text || i.name || i.species || i.effect || labels[i.type]
const tools = [
  ['select', '선택', 'MousePointer2'],
  ['studio', '컷 그리기', 'PencilRuler'],
  ['pan', '화면 이동', 'Hand'],
  ['quick', '스케치', 'PenTool'],
  ['frames', '컷 편집', 'PanelsTopLeft'],
  ['actor', '캐릭터', 'Cat'],
  ['bubble', '말풍선', 'MessageCircle'],
  ['sound', '효과음', 'Type'],
  ['background', '배경', 'Mountain'],
  ['effect', '효과', 'WandSparkles'],
  ['image', '내 그림', 'Images'],
  ['shelf', '보관함', 'Library'],
  ['script', '대본', 'FilePenLine'],
]
export function editorUI(book) {
  return `<div class="toon-head">${b('home', '내 만화', 'ArrowLeft')}
 <input class="toon-title" aria-label="작품 제목" maxlength="80" value="${esc(book.title)}"><small role="status"></small>
 ${b('undo', '실행 취소', 'Undo2', 'toon-icon')}${b('redo', '다시 실행', 'Redo2', 'toon-icon')}
 ${b('save', '파일 저장', 'Save')}${b('preview', '미리보기', 'Eye', 'soft')}${b('export', '내보내기', 'Download', 'primary')}${b('exit', '만화 닫기', 'X', 'toon-icon')}</div>
 <div class="toon-tools">${tools.map((args) => b(...args)).join('')}</div>
 <div class="toon-work">
 <section class="toon-pages">
 <div class="toon-row"><strong>${book.mode === 'scroll' ? '장면' : '페이지'}</strong>${b('add', '페이지 추가', 'Plus', 'toon-icon')}</div>
 <div class="toon-templates">${b('cover', '+ 표지', null, 'soft')}${b('ending', '+ 마무리', null, 'soft')}</div><div class="toon-strip"></div>
 <div class="toon-grid">${b('prevOrder', '앞으로 이동', 'ArrowUp', 'toon-icon')}${b('nextOrder', '뒤로 이동', 'ArrowDown', 'toon-icon')}${b('duplicate', '페이지 복제', 'Copy', 'toon-icon')}${b('delete', '페이지 삭제', 'Trash2', 'toon-icon')}</div></section>
 <section class="toon-center">
 <div class="toon-stage"><div class="toon-sheet"><canvas class="toon-canvas" aria-label="만화 캔버스"></canvas><canvas class="toon-overlay" tabindex="0" aria-label="컷과 요소 편집"></canvas></div></div>
 <div class="toon-footer">${b('pages', '목록', 'Layers', 'toon-mobile')}${b('prev', '이전 장', 'ArrowLeft', 'toon-icon')}<span></span>${b('next', '다음 장', 'ArrowRight', 'toon-icon')}${b('add', '페이지 추가', 'Plus', 'toon-icon')}${b('out', '축소', 'Minus', 'toon-icon')}${b('fit', '맞춤')}${b('in', '확대', 'Plus', 'toon-icon')}${b('options', '설정', 'SlidersHorizontal', 'toon-mobile')}</div>
 </section>
 <section class="toon-side"></section>
 </div><div role="alert" class="toon-note" hidden></div>`
}
