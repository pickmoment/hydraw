import { icon, toolArt } from './icons.js'
import { brushName, toolTitle, sketchModeLabel } from './tool-labels.js'
import { $, btn } from './dom.js'
import { escape as esc } from '../shared/escape.js'
import { sound } from '../audio/sound.js'
import { penPresets } from '../geometry/pen-style.js'
import { pickerHex } from '../scene/gradient.js'
import mark from './mark.svg?inline'

export function createToolbar({ state, session, tools, activeLayer }) {
  const saveAlert = document.createElement('div')
  saveAlert.id = 'save-alert'
  saveAlert.className = 'float'
  saveAlert.setAttribute('role', 'status')
  saveAlert.hidden = true
  saveAlert.innerHTML = `<button data-action="saveRecovery" aria-label="자동 저장 복구">${icon('TriangleAlert', 17)}<span></span></button>`
  $('#stage').append(saveAlert)
  $('#top').innerHTML =
    `<button class="logo" data-action="gallery" aria-label="새 그림 시작하기" title="새 그림 시작하기"><img alt="" src="${mark}">Hydraw</button>
 <button hidden class="animation-return" data-action="animation:close" title="그림으로 돌아가기" aria-label="그림으로 돌아가기">${icon('ArrowLeft', 18)}<span class="label">그림으로</span></button>
 <div class="sep"></div>
 <button class="title" data-action="panel:file" title="그림 메뉴">${icon('Menu', 17)}<span></span>${icon('ChevronDown', 14)}</button>
 <span id="status"></span>
 <div class="grow"></div>
 <button hidden class="animation-save" data-action="animation:save" title="애니메이션 파일 저장" aria-label="애니메이션 파일 저장">${icon('Save', 18)}<span class="label">파일 저장</span></button>
 <button class="new-art" data-action="gallery:header" title="새 그림" aria-label="새 그림" aria-haspopup="dialog">${icon('FilePlus2', 18)}<span class="label">새 그림</span></button>
 <button class="drawing-library" data-action="drawingList" title="그림 목록" aria-label="그림 목록" aria-haspopup="dialog">${icon('Images', 18)}<span class="label">그림 목록</span></button>
 <div class="sep"></div><div class="history">${btn('undo', 'Undo2', '실행 취소 (Ctrl+Z)', '', 18)}${btn('redo', 'Redo2', '다시 실행 (Ctrl+Shift+Z)', '', 18)}</div>
 <div class="sep"></div>
 <button class="focus-toggle" data-action="focusMode" title="집중 모드 (1)" aria-label="집중 모드" aria-keyshortcuts="1">${icon('Focus', 18)}</button>
 <button class="play" data-action="movie" title="과정 보기" aria-label="과정 보기">${icon('Play', 16)}<span class="label">과정 보기</span></button>
 <button class="primary" data-action="panel:export" title="내보내기" aria-label="내보내기">${icon('Download', 17)}<span class="label">내보내기</span></button>`
  function top() {
    const animation = !!state.animation
    for (const b of document.querySelectorAll('#top .logo, #top .new-art, #top .drawing-library'))
      b.hidden = animation
    for (const b of document.querySelectorAll('#top .animation-save, #top .animation-return'))
      b.hidden = !animation
    const play = $('#top .play')
    play.title = animation ? '애니메이션 미리보기' : '과정 보기'
    play.setAttribute('aria-label', play.title)
    play.querySelector('span').textContent = animation ? '미리보기' : '과정 보기'
    const title = $('#top .title')
    title.setAttribute('aria-label', '그림 메뉴 · ' + state.doc.name)
    title.querySelector('span').textContent = state.doc.name
    $('.doc-size').textContent =
      `${state.doc.width.toLocaleString('en-US')} × ${state.doc.height.toLocaleString('en-US')} px`
    popoverState()
    status()
  }
  function popoverState() {
    for (const button of document.querySelectorAll(
      '#top [data-action^="panel:"], #utility [data-action^="panel:"], #side [data-action^="panel:"]',
    )) {
      const expanded = button.dataset.action === 'panel:' + state.panel
      button.setAttribute('aria-controls', 'panel')
      button.setAttribute('aria-expanded', expanded)
      button.classList.toggle('active', expanded)
    }
  }
  function status() {
    const saved = state.animation?.saved ?? session.saved
    const recovery = !state.animation && session.recovery
    const drawings = state.comicDraft?.drawings ?? session.drawings
    const failed = saved === 'failed'
    const warning = failed || !!recovery
    const label = state.comicDraft
      ? '만화에 적용하면 저장됩니다'
      : failed
        ? '자동 저장 실패'
        : warning
          ? '자동 저장 복구'
          : saved === 'saving'
            ? '저장 중'
            : '이 브라우저에 자동 저장됨'
    const headerStatus = $('#status')
    if (headerStatus.title !== label)
      headerStatus.innerHTML = warning
        ? btn(state.animation ? 'save' : 'saveRecovery', 'TriangleAlert', label, '', 17)
        : icon(saved === 'saving' ? 'Loader' : 'HardDrive', 16) + '<span>' + label + '</span>'
    headerStatus.title = label
    saveAlert.hidden = !warning || !!state.animation
    const alertLabel = saveAlert.querySelector('span')
    if (alertLabel.textContent !== label) alertLabel.textContent = label
    for (const dir of [-1, 1]) {
      const undo = dir < 0
      const button = $(undo ? '[data-action=undo]' : '[data-action=redo]')
      const label = undo ? '실행 취소 (Ctrl+Z)' : '다시 실행 (Ctrl+Shift+Z)'
      const destination = !state.animation && drawings.stepDestination(dir)
      button.disabled = !(state.animation?.history ?? drawings).canStep(dir)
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
  let paletteKey
  function colors() {
    const hex = pickerHex(state.color).toUpperCase()
    const button = $('#current-color')
    const expanded = state.panel === 'color'
    button.title = Object.values(state.keys).includes('C') ? '색상 편집' : '색상 편집 (C)'
    button.setAttribute('aria-expanded', expanded)
    const mobile = $('.mobile-palette')
    const key = JSON.stringify([state.doc.palette, state.color, recents])
    if (paletteKey === key && (!mobile || mobile.childElementCount)) {
      $('#colors .rainbow').setAttribute('aria-expanded', expanded)
      return
    }
    paletteKey = key
    button.innerHTML = `<i style="background:${hex}"></i>${hex}${icon('ChevronDown', 14)}`
    button.setAttribute('aria-label', '현재 색상 ' + hex + ' 편집')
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
      wash: state.wash.tip === 'stamp' ? null : state.wash.size,
      sketch: state.pen.size,
      touch: state.touchSize,
      eraser: state.eraseMode === 'stroke' ? state.eraser : null,
      text: state.text.size,
    }[t]
    const label =
      t === 'pen'
        ? penPresets[state.pen.tip]?.label
        : t === 'wash'
          ? brushName(state.wash)
          : t === 'eraser' && state.eraseMode === 'object'
            ? '도형 지우기'
            : tools[t]
    const value = state.editingSelection
      ? tools[t] + ' · 선택 편집'
      : state.faceSelection
        ? '면 선택'
        : state.sketching
          ? state.eraseDivider
            ? '밑그림 선 지우기'
            : state.dividerMode === 'ruler'
              ? sketchModeLabel(state)
              : '밑그림 선'
          : `${state.tracing ? '따라 그리기' : (label ?? tools[t])}${size ? '  ' + Math.round(size) + ' px' : ''}`
    for (const button of document.querySelectorAll('#quick-tool, #tool-summary')) {
      if (!button.childElementCount)
        button.innerHTML = icon('SlidersHorizontal', 15) + '<span></span>' + icon('ChevronDown', 13)
      if (button.children[1].textContent !== value) button.children[1].textContent = value
      button.firstElementChild.style.color = t === 'wash' ? state.wash.color : ''
      button.title = tools[t] + ' 설정'
      button.setAttribute('aria-label', value === tools[t] ? button.title : value + ' · ' + button.title)
      button.setAttribute('aria-controls', 'panel')
      button.setAttribute('aria-expanded', String(state.panel === 'tool'))
    }
  }
  const bar = $('#dock')
  bar.innerHTML =
    Object.keys(tools)
      .filter((k) => k !== 'touch')
      .map(
        (k) =>
          `<button class="tool" data-action="tool:${k}">${toolArt(k)}<span>${toolTitle(k)}</span><i class="tool-settings-hint" aria-hidden="true">${icon('ChevronDown', 11)}</i></button>`,
      )
      .join('') +
    `<button class="symmetry-tool" data-action="panel:sym" tabindex="-1" aria-label="대칭" aria-controls="panel">${icon('FlipHorizontal2', 21)}<span>대칭</span></button>`
  const toolButtons = [...bar.querySelectorAll('.tool')]
  bar.querySelector('[data-action="tool:wash"]').setAttribute('popovertarget', 'studio-media')
  const sym = bar.querySelector('.symmetry-tool')
  let dockKey
  function dock() {
    summary()
    const key = [
      state.tool,
      state.panel === 'tool',
      state.panel === 'sym',
      state.sym,
      ...Object.values(state.keys),
    ].join(':')
    if (key === dockKey) return
    dockKey = key
    $('#art').setAttribute('aria-keyshortcuts', state.keys.draw)
    for (const button of toolButtons) {
      const k = button.dataset.action.slice(5)
      const active = k === state.tool || (k === 'fill' && state.tool === 'touch')
      button.tabIndex = active ? 0 : -1
      button.classList.toggle('active', active)
      button.querySelector('.tool-settings-hint').hidden = !active
      button.setAttribute(
        'aria-keyshortcuts',
        k === 'fill' ? `${state.keys.fill} ${state.keys.touch}` : state.keys[k],
      )
      button.setAttribute('aria-pressed', active)
      if (k === 'wash') {
        button.title = `화실 (${state.keys[k]}) · 재료 선택`
        button.setAttribute('aria-controls', 'studio-media')
        continue
      }
      button.title =
        k === 'fill'
          ? `채색 · 채우기 (${state.keys.fill}) · 붓결 (${state.keys.touch}) · 한 번 더 눌러 설정`
          : `${tools[k]} (${state.keys[k]}) · 한 번 더 눌러 설정`
      if (active) {
        button.setAttribute('aria-controls', 'panel')
        button.setAttribute('aria-expanded', state.panel === 'tool')
      } else {
        button.removeAttribute('aria-controls')
        button.removeAttribute('aria-expanded')
      }
    }
    sym.tabIndex = -1
    sym.setAttribute('aria-pressed', state.sym)
    sym.setAttribute('aria-expanded', state.panel === 'sym')
    sym.title = '대칭 설정 · ' + (state.sym ? '켬' : '끔')
  }
  const side = $('#side')
  $('#utility').innerHTML =
    btn('panel:sound', 'VolumeX', '소리 설정', '', 18) +
    btn('help', 'CircleHelp', '도움말 및 단축키 (?)', '', 18)
  const volume = $('#utility [data-action="panel:sound"]')
  side.innerHTML = `<button class="layer-button" data-action="panel:layers" aria-controls="panel"></button>
    <button data-action="panel:board" aria-label="그림판" title="그림판" aria-controls="panel">${icon('PanelsTopLeft', 18)}<span class="board-label">그림판</span></button>`
  function rails() {
    colors()
    dock()
    const layer = activeLayer()
    const count = state.doc.layers.length
    const layers = side.querySelector('.layer-button')
    const label = `레이어 ${count}개 · ${layer.name}${layer.locked ? ' · 잠김' : ''}${layer.visible ? '' : ' · 숨김'}`
    const hasShortcut = !Object.values(state.keys).includes('L')
    layers.title = hasShortcut ? label + ' (L)' : label
    if (hasShortcut) layers.setAttribute('aria-keyshortcuts', 'L')
    else layers.removeAttribute('aria-keyshortcuts')
    if (layers.getAttribute('aria-label') !== label) {
      layers.setAttribute('aria-label', label)
      layers.dataset.locked = layer.locked
      layers.dataset.hidden = !layer.visible
      const symbol = layer.locked ? 'Lock' : layer.visible ? 'Layers' : 'EyeOff'
      layers.innerHTML =
        icon(symbol, 18) +
        `<span>레이어 ${count}개</span><small>${esc(layer.name)}</small>${count > 1 ? `<small>· 총 ${count}개</small>` : ''}`
    }
    if (volume.dataset.muted !== String(!sound.volume)) {
      volume.dataset.muted = !sound.volume
      volume.innerHTML = icon(sound.volume ? 'Volume2' : 'VolumeX', 18)
    }
    popoverState()
    $('#zoom [data-action=hand]').setAttribute('aria-pressed', String(!!state.hand))
    const fullscreen = $('[data-action=canvasView]')
    const expanded = document.body.classList.contains('canvas-view')
    if (fullscreen.getAttribute('aria-pressed') === String(expanded)) return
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
