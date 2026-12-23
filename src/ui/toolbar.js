import { icon, toolArt } from './icons.js'
import { $, btn } from './dom.js'
import { escape as esc } from '../shared/escape.js'
import { sound } from '../audio/sound.js'
import mark from './mark.svg?inline'

export function createToolbar({ state, session, tools, activeLayer, syncPicker }) {
  const on = (p) => (state.panel === p ? 'active' : '')
  function top() {
    $('#top').innerHTML =
      `<button class="logo" data-action="gallery" aria-label="새 그림 · 밑그림" title="새 그림 · 밑그림"><img alt="" src="${mark}">Hydraw</button>
 <button class="new-art" data-action="gallery:header">${icon('FilePlus2', 16)}새 그림</button><div class="sep"></div>
 <button class="title ${on('file')}" data-action="panel:file" title="그림 메뉴"><span>${esc(state.doc.name)}</span>${icon('ChevronDown', 15)}</button>
 <button class="doc-size" data-action="resize:header" title="그림 크기 변경">${state.doc.width} × ${state.doc.height} px</button><span id="status"></span>
 <div class="grow"></div><div class="history">${btn('undo', 'Undo2', '실행 취소 (Ctrl+Z)', '', 18)}${btn('redo', 'Redo2', '다시 실행 (Ctrl+Shift+Z)', '', 18)}</div>
 <div class="sep"></div>
 <button class="play" data-action="movie" title="타임랩스 재생" aria-label="과정 보기">${icon('Play', 16)}<span class="label">과정 보기</span></button>
 <button class="primary" data-action="panel:export" title="내보내기" aria-label="내보내기">${icon('Download', 17)}<span class="label">내보내기</span></button>`
    status()
  }
  function status() {
    const { saved, history: hist } = session
    $('#status').innerHTML = icon(saved, 17)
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
    const current = state.color.toLowerCase()
    const custom = !all.some((c) => c.toLowerCase() === current)
    $('#colors').innerHTML =
      all
        .map((c) => {
          const active = c.toLowerCase() === current
          return `<button aria-label="색상 ${esc(c)}" aria-pressed="${active}" title="${esc(c)}" class="swatch ${active ? 'chosen' : ''}" style="--c:${esc(c)}" data-action="color:${esc(c)}"></button>`
        })
        .join('') + btn('panel:color', 'Plus', '색상 만들기', custom ? 'rainbow chosen' : 'rainbow', 16)
    if (custom) $('#colors .rainbow').style.setProperty('--c', state.color)
    syncPicker(state)
  }
  function dock() {
    const t = state.tool
    $('#dock').innerHTML = ['transform', 'pen', 'blob', 'fill', 'text', 'eraser']
      .map(
        (k) =>
          `<button class="tool ${k === t ? 'active' : ''}" aria-pressed="${k === t}" data-action="tool:${k}" title="${tools[k]} (${state.keys[k]}) · 한 번 더 눌러 설정">${toolArt(k)}<span>${tools[k]}</span></button>`,
      )
      .join('')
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
          `<button data-action="panel:${k}" title="${n}" aria-label="${n}" class="${on(k) || (k === 'sym' && state.sym ? 'active' : '')}">${icon(i, 20)}<span>${n}</span></button>`,
      )
      .join('')
    $('#utility').innerHTML =
      btn('panel:sound', sound.volume ? 'Volume2' : 'VolumeX', '소리 설정', on('sound'), 18) +
      btn('help', 'CircleHelp', '도움말 및 단축키', '', 18)
    if (state.pin) {
      const b = $('#side button')
      b.classList.add('pinned')
      b.title = '직접 선택 · ' + activeLayer().name
    }
    $('#zoom [data-action=hand]').setAttribute('aria-pressed', String(!!state.hand))
  }
  $('#zoom').innerHTML =
    btn('hand', 'Hand', '화면 이동 (Space)', 'hand', 17) +
    '<div class="sep"></div>' +
    btn('minus', 'Minus', '축소', '', 16) +
    '<button data-action="fit" title="화면에 맞춤" class="pct"></button>' +
    btn('plus', 'Plus', '확대', '', 16) +
    '<div class="sep"></div>' +
    btn('fit', 'Scan', '화면에 맞춤 (0)', 'fit', 17) +
    btn('fitSelection', 'ScanSearch', '선택 영역 맞춤 (2)', '', 17) +
    btn('inspector', 'PanelRight', '속성 패널 접기 · 펼치기', 'collapse', 17)
  return { top, colors, dock, rails, status }
}
