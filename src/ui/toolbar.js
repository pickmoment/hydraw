import { icon, toolArt } from './icons.js'
import { $, btn } from './dom.js'
import { escape as esc } from '../shared/escape.js'
import { sound } from '../audio/sound.js'
import mark from './mark.svg?inline'

export function createToolbar({ state, session, tools, activeLayer }) {
  const on = (p) => (state.panel === p ? 'active' : '')
  function top() {
    $('#top').innerHTML =
      `<button class="logo" data-action="gallery" aria-label="새 그림 · 밑그림" title="새 그림 · 밑그림"><img alt="" src="${mark}">Hydraw</button>
 <button class="new-art" data-action="gallery:header">${icon('FilePlus2', 16)}새 그림</button>
 <button class="drawing-library" data-action="drawingList" aria-label="그림 목록" title="그림 목록">${icon('Images', 17)}<span class="label">그림 목록</span></button><div class="sep"></div>
 <button class="title ${on('file')}" data-action="panel:file" title="그림 메뉴"><span>${esc(state.doc.name)}</span>${icon('ChevronDown', 15)}</button>
 <button class="doc-size" data-action="resize:header" title="그림 크기 변경">${state.doc.width} × ${state.doc.height} px</button><span id="status"></span>
 <div class="grow"></div><div class="history">${btn('undo', 'Undo2', '실행 취소 (Ctrl+Z)', '', 18)}${btn('redo', 'Redo2', '다시 실행 (Ctrl+Shift+Z)', '', 18)}</div>
 <div class="sep"></div>
 <button class="play" data-action="movie" title="타임랩스 재생" aria-label="과정 보기">${icon('Play', 16)}<span class="label">과정 보기</span></button>
 <button class="primary" data-action="panel:export" title="내보내기" aria-label="내보내기">${icon('Download', 17)}<span class="label">내보내기</span></button>`
    status()
  }
  function status() {
    const { saved, drawings } = session
    $('#status').innerHTML = icon(saved, 17)
    $('#status').title =
      saved === 'CloudCheck'
        ? '이 브라우저에 자동 저장됨'
        : saved === 'Loader'
          ? '저장 중'
          : '자동 저장 실패'
    $('[data-action=undo]').disabled = !drawings.canStep(-1)
    $('[data-action=redo]').disabled = !drawings.canStep(1)
  }
  function colors() {
    const all = [...state.doc.palette].reverse()
    const current = state.color.toLowerCase()
    const custom = !all.some((c) => c.toLowerCase() === current)
    const palette = $('#colors')
    const scroll = palette.querySelector('.swatches')?.scrollLeft ?? 0
    palette.innerHTML =
      '<div class="swatches">' +
      all
        .map((c) => {
          const active = c.toLowerCase() === current
          return `<button aria-label="색상 ${esc(c)}" aria-pressed="${active}" title="${esc(c)}" class="swatch ${active ? 'chosen' : ''}" style="--c:${esc(c)}" data-action="color:${esc(c)}"></button>`
        })
        .join('') +
      '</div>' +
      btn('panel:color', 'Plus', '색상 만들기', custom ? 'rainbow chosen' : 'rainbow', 16)
    palette.querySelector('.swatches').scrollLeft = scroll
    if (custom) palette.querySelector('.rainbow').style.setProperty('--c', state.color)
  }
  function dock() {
    const t = state.tool
    const bar = $('#dock')
    const focused = bar.contains(document.activeElement) ? document.activeElement.dataset.action : ''
    bar.innerHTML = ['transform', 'pen', 'blob', 'fill', 'text', 'eraser']
      .map((k) => {
        const active = k === t
        const settings = active ? ` aria-controls="panel" aria-expanded="${state.panel === 'tool'}"` : ''
        return `<button class="tool ${active ? 'active' : ''}" aria-pressed="${active}"${settings} data-action="tool:${k}" title="${tools[k]} (${state.keys[k]}) · 한 번 더 눌러 설정">${toolArt(k)}<span>${tools[k]}</span></button>`
      })
      .join('')
    if (focused) bar.querySelector(`[data-action="${focused}"]`)?.focus({ preventScroll: true })
  }
  function rails() {
    colors()
    dock()
    const layer = activeLayer()
    const side = $('#side')
    const focused = side.contains(document.activeElement) ? document.activeElement.dataset.action : ''
    side.innerHTML = [
      ['layers', 'Layers', '레이어'],
      ['style', 'Sparkles', '스타일'],
      ['sym', 'FlipHorizontal2', '대칭'],
    ]
      .map(([k, i, n]) => {
        const layers = k === 'layers'
        const label = layers ? `레이어 · ${esc(layer.name)}` : n
        const title = layers && state.pin ? `직접 선택 · ${esc(layer.name)}` : label
        const cls = [
          on(k) || (k === 'sym' && state.sym ? 'active' : ''),
          layers ? 'layer-button' : '',
          layers && state.pin ? 'pinned' : '',
        ].join(' ')
        return `<button data-action="panel:${k}" title="${title}" aria-label="${label}" aria-controls="panel" aria-expanded="${state.panel === k}" class="${cls}">${icon(i, 18)}${layers ? `<span>${esc(layer.name)}</span>` : ''}</button>`
      })
      .join('')
    $('#utility').innerHTML =
      btn('panel:sound', sound.volume ? 'Volume2' : 'VolumeX', '소리 설정', on('sound'), 18) +
      btn('help', 'CircleHelp', '도움말 및 단축키', '', 18)
    if (focused) side.querySelector(`[data-action="${focused}"]`)?.focus({ preventScroll: true })
    $('#zoom [data-action=hand]').setAttribute('aria-pressed', String(!!state.hand))
    const fullscreen = $('[data-action=canvasView]')
    const expanded = document.body.classList.contains('canvas-view')
    fullscreen.setAttribute('aria-pressed', String(expanded))
    fullscreen.title = expanded ? '상단바 다시 표시' : '전체 보기 · 상단바 숨기기'
    fullscreen.innerHTML = icon(expanded ? 'Minimize' : 'Maximize', 17)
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
    btn('canvasView', 'Maximize', '전체 보기', '', 17)
  return { top, colors, dock, rails, status }
}
