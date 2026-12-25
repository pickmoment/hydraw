import { icon, toolArt } from './icons.js'
import { $, btn } from './dom.js'
import { escape as esc } from '../shared/escape.js'
import { sound } from '../audio/sound.js'
import { penPresets } from '../geometry/pen-style.js'
import { pickerHex } from '../scene/gradient.js'
import mark from './mark.svg?inline'

export function createToolbar({ state, session, tools, activeLayer }) {
  const on = (p) => (state.panel === p ? 'active' : '')
  const saveAlert = document.createElement('div')
  saveAlert.id = 'save-alert'
  saveAlert.className = 'float'
  saveAlert.setAttribute('role', 'status')
  saveAlert.hidden = true
  saveAlert.innerHTML = `<button data-action="saveRecovery" aria-label="자동 저장 복구">${icon('CloudOff', 17)}<span></span></button>`
  $('#stage').append(saveAlert)
  function top() {
    $('#top').innerHTML =
      `<button class="logo" data-action="gallery" aria-label="새 그림 시작하기" title="새 그림 시작하기"><img alt="" src="${mark}">Hydraw</button>
 <div class="sep"></div>
 <button class="title" data-action="panel:file" title="그림 메뉴" aria-label="그림 메뉴 · ${esc(state.doc.name)}">${icon('Menu', 17)}<span>${esc(state.doc.name)}</span>${icon('ChevronDown', 14)}</button>
 <span id="status"></span>
 <div class="grow"></div>
 <button class="new-art" data-action="gallery:header" title="새 그림" aria-label="새 그림" aria-haspopup="dialog">${icon('FilePlus2', 18)}<span class="label">새 그림</span></button>
 <button class="drawing-library" data-action="drawingList" title="그림 목록" aria-label="그림 목록" aria-haspopup="dialog">${icon('Images', 18)}<span class="label">그림 목록</span></button>
 <div class="sep"></div><div class="history">${btn('undo', 'Undo2', '실행 취소 (Ctrl+Z)', '', 18)}${btn('redo', 'Redo2', '다시 실행 (Ctrl+Shift+Z)', '', 18)}</div>
 <div class="sep"></div>
 <button class="focus-toggle" data-action="focusMode" title="집중 모드 (1)" aria-label="집중 모드" aria-keyshortcuts="1">${icon('Focus', 18)}</button>
 <button class="play" data-action="movie" title="과정 보기" aria-label="과정 보기">${icon('Play', 16)}<span class="label">과정 보기</span></button>
 <button class="primary" data-action="panel:export" title="내보내기" aria-label="내보내기">${icon('Download', 17)}<span class="label">내보내기</span></button>`
    $('.doc-size').textContent =
      `${state.doc.width.toLocaleString('en-US')} × ${state.doc.height.toLocaleString('en-US')} px`
    popoverState()
    status()
  }
  function popoverState() {
    for (const button of document.querySelectorAll(
      '#top [data-action^="panel:"], #utility [data-action^="panel:"]',
    )) {
      const expanded = button.dataset.action === 'panel:' + state.panel
      button.setAttribute('aria-controls', 'panel')
      button.setAttribute('aria-expanded', expanded)
      button.classList.toggle('active', expanded)
    }
  }
  function status() {
    const { saved, drawings, recovery } = session
    const failed = saved === 'CloudOff'
    const warning = failed || !!recovery
    const label = failed
      ? '자동 저장 실패'
      : warning
        ? '자동 저장 복구'
        : saved === 'Loader'
          ? '저장 중'
          : '이 브라우저에 자동 저장됨'
    const headerStatus = $('#status')
    headerStatus.innerHTML = warning
      ? btn('saveRecovery', 'CloudOff', label, '', 17)
      : icon(saved, 16) + '<span>' + label + '</span>'
    headerStatus.title = label
    saveAlert.hidden = !warning
    const alertLabel = saveAlert.querySelector('span')
    if (alertLabel.textContent !== label) alertLabel.textContent = label
    for (const dir of [-1, 1]) {
      const undo = dir < 0
      const button = $(undo ? '[data-action=undo]' : '[data-action=redo]')
      const label = undo ? '실행 취소 (Ctrl+Z)' : '다시 실행 (Ctrl+Shift+Z)'
      const destination = drawings.stepDestination(dir)
      button.disabled = !drawings.canStep(dir)
      button.title = destination ? `${label} · ‘${destination}’ 그림으로 이동` : label
      button.setAttribute('aria-label', button.title)
    }
  }
  const recents = []
  $('.color-heading [data-action=pick]').innerHTML = icon('Pipette', 17)
  $('.color-heading [data-action=palettes]').innerHTML = icon('Palette', 18)
  function rememberColor(c) {
    const hex = pickerHex(c).toUpperCase()
    const index = recents.indexOf(hex)
    if (index >= 0) recents.splice(index, 1)
    recents.unshift(hex)
    recents.length = Math.min(recents.length, 7)
  }
  function colors() {
    const hex = pickerHex(state.color).toUpperCase()
    const button = $('#current-color')
    const expanded = state.panel === 'color'
    button.innerHTML = `<i style="background:${hex}"></i>${hex}${icon('ChevronDown', 14)}`
    button.title = Object.values(state.keys).includes('C') ? '색상 편집' : '색상 편집 (C)'
    button.setAttribute('aria-label', '현재 색상 ' + hex + ' 편집')
    button.setAttribute('aria-expanded', expanded)
    const recent = recents.filter((c) => c !== hex).slice(0, 6)
    const previous = recent.length
      ? '<small>최근</small>' +
        recent
          .map(
            (c) =>
              `<button class="swatch" style="--c:${c}" data-action="color:${c}" title="최근 색상 ${c}" aria-label="최근 색상 ${c}"></button>`,
          )
          .join('')
      : ''
    const all = [...state.doc.palette].reverse()
    const current = state.color.toLowerCase()
    const custom = !all.some((c) => c.toLowerCase() === current)
    const palette = $('#colors')
    const focus = $('#workspace-controls').contains(document.activeElement)
      ? document.activeElement.dataset.action
      : null
    const { scrollLeft = 0, scrollTop = 0 } = palette.querySelector('.swatches') ?? {}
    const swatches = all
      .map((c) => {
        const active = c.toLowerCase() === current
        return `<button aria-label="색상 ${esc(c)}" aria-pressed="${active}" title="${esc(c)}" class="swatch ${active ? 'chosen' : ''}" style="--c:${esc(c)}" data-action="color:${esc(c)}"></button>`
      })
      .join('')
    $('#recent-colors').innerHTML = previous
    palette.innerHTML =
      '<div class="swatches">' +
      swatches +
      '</div>' +
      `<button data-action="panel:color" class="rainbow ${custom ? 'chosen' : ''}" style="--c:${hex}"
        aria-label="색상 만들기" title="색상 만들기 · ${hex}" aria-controls="panel" aria-expanded="${expanded}"></button>`
    Object.assign(palette.querySelector('.swatches'), { scrollLeft, scrollTop })
    const mobile = $('.mobile-palette')
    if (mobile)
      mobile.innerHTML = `<div class="swatches">${swatches}</div><div class="previous">${previous}</div>`
    if (focus && !document.activeElement.closest('#workspace-controls')) {
      const match = [...palette.querySelectorAll('button')].find((b) => b.dataset.action === focus)
      ;(match ?? button).focus({ preventScroll: true })
    }
  }
  function summary() {
    const t = state.tool
    const size = {
      pen: state.pen.size,
      sketch: state.pen.size,
      touch: state.touchSize,
      eraser: state.eraseMode === 'stroke' ? state.eraser : null,
      text: state.text.size,
    }[t]
    const label =
      t === 'pen'
        ? penPresets[state.pen.tip]?.label
        : t === 'eraser' && state.eraseMode === 'object'
          ? '도형 지우기'
          : tools[t]
    const value = state.sketching
      ? state.eraseDivider
        ? '밑그림 선 지우기'
        : '밑그림 선'
      : `${state.tracing ? '따라 그리기' : (label ?? tools[t])}${size ? '  ' + Math.round(size) + ' px' : ''}`
    for (const button of document.querySelectorAll('#quick-tool, #tool-summary')) {
      if (!button.childElementCount)
        button.innerHTML = icon('SlidersHorizontal', 15) + '<span></span>' + icon('ChevronDown', 13)
      if (button.children[1].textContent !== value) button.children[1].textContent = value
      button.title = tools[t] + ' 설정'
      button.setAttribute('aria-label', value === tools[t] ? button.title : value + ' · ' + button.title)
      button.setAttribute('aria-controls', 'panel')
      button.setAttribute('aria-expanded', String(state.panel === 'tool'))
    }
  }
  function dock() {
    summary()
    const t = state.tool
    const bar = $('#dock')
    const focused = bar.contains(document.activeElement) ? document.activeElement.dataset.action : ''
    bar.innerHTML = Object.keys(tools)
      .map((k) => {
        const active = k === t
        const settings = active ? ` aria-controls="panel" aria-expanded="${state.panel === 'tool'}"` : ''
        const hint = active
          ? `<i class="tool-settings-hint" aria-hidden="true">${icon('ChevronDown', 11)}</i>`
          : ''
        return `<button class="tool ${active ? 'active' : ''}" tabindex="${active ? 0 : -1}" aria-keyshortcuts="${state.keys[k]}" aria-pressed="${active}"${settings} data-action="tool:${k}" title="${tools[k]} (${state.keys[k]}) · 한 번 더 눌러 설정">${toolArt(k)}<span>${tools[k]}</span>${hint}</button>`
      })
      .join('')
    bar.insertAdjacentHTML(
      'beforeend',
      `<button class="symmetry-tool" data-action="panel:sym" tabindex="-1" aria-label="대칭" aria-pressed="${state.sym}" aria-controls="panel" aria-expanded="${state.panel === 'sym'}" title="대칭 설정 · ${state.sym ? '켬' : '끔'}">${icon('FlipHorizontal2', 21)}<span>대칭</span></button>`,
    )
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
      ['board', 'PanelsTopLeft', '그림판'],
    ]
      .map(([k, i, n]) => {
        const layers = k === 'layers'
        const label = layers
          ? `레이어 ${state.doc.layers.length}개 · ${esc(layer.name)} · ${state.pin ? '직접 선택' : '자동'}${layer.locked ? ' · 잠김' : ''}${layer.visible ? '' : ' · 숨김'}`
          : n
        const title = layers && !Object.values(state.keys).includes('L') ? label + ' (L)' : label
        const cls = [on(k), layers ? 'layer-button' : '', layers && state.pin ? 'pinned' : ''].join(' ')
        const caption = layers
          ? `<span>레이어 ${state.doc.layers.length}</span><small>· ${esc(layer.name)}</small>`
          : `<span class="${k}-label">${n}</span>`
        const shortcut =
          layers && !Object.values(state.keys).includes('L') ? 'aria-keyshortcuts="L"' : ''
        return `<button data-action="panel:${k}" ${shortcut} title="${title}" aria-label="${label}" aria-controls="panel" aria-expanded="${state.panel === k}" class="${cls}">${icon(i, 18)}${caption}</button>`
      })
      .join('')
    $('#utility').innerHTML =
      btn('panel:sound', sound.volume ? 'Volume2' : 'VolumeX', '소리 설정', on('sound'), 18) +
      btn('help', 'CircleHelp', '도움말 및 단축키 (?)', '', 18)
    popoverState()
    if (focused) side.querySelector(`[data-action="${focused}"]`)?.focus({ preventScroll: true })
    $('#zoom [data-action=hand]').setAttribute('aria-pressed', String(!!state.hand))
    const fullscreen = $('[data-action=canvasView]')
    const expanded = document.body.classList.contains('canvas-view')
    fullscreen.setAttribute('aria-pressed', String(expanded))
    fullscreen.title = expanded ? '상단바 다시 표시' : '전체 보기 · 상단바 숨기기'
    fullscreen.innerHTML = icon(expanded ? 'Minimize2' : 'Maximize2', 17)
  }
  $('#zoom').innerHTML =
    '<button class="doc-size" data-action="resize:header" title="그림 크기 변경"></button><div class="sep"></div><button id="tool-summary" data-action="panel:tool"></button><div class="grow"></div><div id="footer-side"></div><div class="sep"></div>' +
    btn('toggleSketch', 'Eye', '밑그림 선 표시 (3)', '', 17) +
    btn('hand', 'Hand', '화면 이동 (Space)', 'hand', 17) +
    '<div class="sep"></div>' +
    btn('minus', 'Minus', '축소', '', 16) +
    '<button data-action="fit" title="화면에 맞춤" class="pct"></button>' +
    btn('plus', 'Plus', '확대', '', 16) +
    '<div class="sep"></div>' +
    btn('fit', 'Scan', '화면에 맞춤 (0)', 'fit', 17) +
    btn('fitSelection', 'ScanSearch', '선택 영역 맞춤 (2)', '', 17) +
    btn('canvasView', 'Maximize2', '전체 보기', '', 17)
  return { top, colors, dock, rails, status, rememberColor, summary }
}
