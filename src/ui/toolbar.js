import { icon, toolArt } from './icons.js'
import { $, btn } from './dom.js'
import { escape as esc } from '../shared/escape.js'
import { sound } from '../audio/sound.js'
import mark from './mark.svg?inline'
export function createToolbar({ state, session, tools, activeLayer }) {
  const on = (p) => (state.panel === p ? 'active' : '')
  function top() {
    $('#top').innerHTML =
      `<button class="logo" data-action="gallery" title="새 그림 · 밑그림"><img alt="" src="${mark}">hydraw</button><div class="sep"></div>
 <button class="title ${on('file')}" data-action="panel:file" title="그림 메뉴"><span>${esc(state.doc.name)}</span>${icon('ChevronDown', 16)}</button><span id="status"></span>
 <button class="doc-size" data-action="resize:header" title="그림 크기 변경">${icon('Scaling', 15)}${state.doc.width} × ${state.doc.height} px</button>
 <div class="grow"></div><div class="history">${btn('undo', 'Undo2', '실행 취소 (Ctrl+Z)', '', 21)}${btn('redo', 'Redo2', '다시 실행 (Ctrl+Shift+Z)', '', 21)}</div><div class="sep"></div>
 <button class="play" data-action="movie" title="타임랩스 재생" aria-label="과정 보기">${icon('Play', 18)}<span class="label">과정 보기</span></button>
 <button class="primary" data-action="panel:export" title="내보내기" aria-label="내보내기">${icon('Download', 18)}<span class="label">내보내기</span></button>`
    status()
  }

  function status() {
    const { saved, history: hist } = session
    $('#status').innerHTML = icon(saved, 18)
    $('#status').title =
      saved === 'CloudCheck'
        ? '이 브라우저에 자동 저장됨'
        : saved === 'Loader'
          ? '저장 중'
          : '자동 저장 실패'
    $('[data-action=undo]').disabled = !hist.index
    $('[data-action=redo]').disabled = hist.index >= hist.frames.length - 1
  }

  function colors() {
    const all = [...state.doc.palette].reverse()
    if (!all.some((c) => c.toUpperCase() === state.color.toUpperCase())) all[0] = state.color
    $('#colors').innerHTML =
      all
        .map((c, i) => {
          const active = c.toUpperCase() === state.color.toUpperCase()
          return `<button aria-label="색상 ${esc(c)}" aria-pressed="${active}" title="${esc(c)}" class="swatch ${active ? 'chosen' : ''}" style="--c:${esc(c)}" data-action="color:${esc(c)}">${active ? icon('Check', 18) : ''}</button>`
        })
        .join('') +
      '<div class="rule"></div><button class="rainbow" data-action="panel:color" aria-label="색상 만들기" title="색상 만들기">' +
      icon('Plus', 18) +
      '</button>'
  }
  function dock() {
    const t = state.tool,
      size = state[t]
    const scope =
      t === 'fill'
        ? { all: '전체', current: '현재', ink: '선화', custom: '지정' }[state.fillReference.mode]
        : null
    const config =
      size && t !== 'blob'
        ? `<span class="sample"><i style="--size:${Math.min(29, Math.max(5, size))}px;--c:${t === 'eraser' ? '#f5f6fb' : esc(state.color)}"></i></span><span>${size} px</span>`
        : icon('SlidersHorizontal', 22) + (scope ? scope + ' 참조' : '설정')
    $('#dock').innerHTML =
      Object.entries(tools)
        .map(
          ([k, v], index) =>
            `<button class="tool ${k === t ? 'active' : ''}" aria-pressed="${k === t}" data-action="tool:${k}" title="${v} (${state.keys[k]}) · 한 번 더 눌러 설정">${toolArt(k)}<span>${v}</span></button>`,
        )
        .join('') +
      `<div class="sep"></div><button class="config ${on('tool')}" data-action="panel:tool" title="${tools[t]} 설정" aria-label="${tools[t]} 설정">${config}</button>`
  }
  function rails() {
    colors()
    dock()
    $('#side').innerHTML = [
      ['layers', 'Layers', '레이어'],
      ['style', 'Sparkles', '스타일'],
      ['sym', 'FlipHorizontal2', '대칭'],
    ]
      .map(
        ([k, i, n]) =>
          `<button data-action="panel:${k}" title="${n}" aria-label="${n}" class="${on(k) || (k === 'sym' && state.sym !== 'none' ? 'active' : '')}">${icon(i, 23)}${n}</button>`,
      )
      .join('')
    $('#utility').innerHTML =
      btn('panel:sound', sound.volume ? 'Volume2' : 'VolumeX', '소리 설정', on('sound')) +
      btn('help', 'CircleHelp', '도움말 및 단축키')
    if (state.pin) {
      const button = $('#side button')
      button.classList.add('pinned')
      button.title = '직접 선택 · ' + activeLayer().name
    }
  }
  $('#zoom').innerHTML =
    btn('minus', 'Minus', '축소', '', 17) +
    '<button data-action="fit" title="화면에 맞춤" class="pct"></button>' +
    btn('plus', 'Plus', '확대', '', 17) +
    '<div class="sep"></div>' +
    btn('fit', 'Maximize', '화면에 맞춤 (0)', 'fit', 17)

  return { top, colors, dock, rails, status }
}
