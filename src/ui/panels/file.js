import { icon } from '../icons.js'
import { sound } from '../../audio/sound.js'
import { defaultSize, validSize, sameSize } from '../../shared/dimensions.js'
import { fingerSettings } from './finger.js'
import { sketchSources } from './sketch-sources.js'

export function bindFileMenu({ panel, installButton, state }) {
  const name = document.createElement('span')
  name.className = 'menu-document'
  name.textContent = state.doc.name
  panel.querySelector('#panel-title').after(name)
  if (installButton) panel.querySelector('.menu-group').append(installButton)
  const buttons = panel.querySelectorAll('.menu-sections button')
  function select(current) {
    for (const button of buttons) {
      const active = button === current
      button.setAttribute('aria-pressed', active)
      button.classList.toggle('active', active)
      panel.querySelector('#' + button.getAttribute('aria-controls')).hidden = !active
    }
  }
  for (const button of buttons) {
    button.onclick = () => {
      select(button)
      panel.scrollTop = 0
      const section = panel.querySelector('#' + button.getAttribute('aria-controls'))
      const first = section.querySelector('.segment .active') ?? section.querySelector('button:enabled')
      first?.focus({ preventScroll: true })
    }
  }
}

export function filePanel(context, controls) {
  const { $, action } = controls
  // Keep the current section when changing theme or touch settings rebuilds the panel.
  const current = $('.menu-sections .active')?.getAttribute('aria-controls') ?? 'menu-file'
  const sections = [
    ['menu-file', '파일', documentActions(context.state, controls)],
    ['menu-insert', '삽입', insertActions(context.state, controls)],
    ['menu-settings', '화면 설정', workspaceSettings(context, controls)],
  ]
  const buttons = sections.map(
    ([id, label]) =>
      `<button aria-controls="${id}" aria-pressed="${current === id}" class="${current === id ? 'active' : ''}">${label}</button>`,
  )
  const pages = sections.map(
    ([id, , body]) => `<div id="${id}" class="${id}" ${current === id ? '' : 'hidden'}>${body}</div>`,
  )
  return `<div class="segment menu-sections" role="group" aria-label="메뉴 선택">${buttons.join('')}</div>
    ${pages.join('')}
    <div class="menu-group menu-help">${action('help', 'CircleHelp', '도움말 및 단축키', '?')}</div>`
}

function documentActions(state, { action }) {
  const { doc } = state
  return (
    (state.animation
      ? '<div class="menu-group"><div class="menu-start">' +
        action('animation:library', 'FilePlus2', '새 애니메이션') +
        action('animation:list', 'Images', '작품 목록') +
        '</div>' +
        action('animation:import', 'FolderOpen', '프로젝트 열기 <small>.hydraw-anim</small>') +
        action('animation:motion', 'Film', '모션과 카메라 편집')
      : state.comicDraft
        ? '<div class="menu-group">' +
          action('comicApply', 'Check', '만화에 적용') +
          action('comicCancel', 'X', '편집 취소')
        : '<div class="menu-group"><div class="menu-start">' +
          action('gallery', 'FilePlus2', '새 그림') +
          action('drawingList', 'Images', '그림 목록') +
          '</div>' +
          action('load', 'FolderOpen', '프로젝트 열기 <small>.hydraw</small>', 'Ctrl O')) +
    action('save', 'Save', state.animation ? '애니메이션 파일 저장' : 'Hydraw 파일 저장', 'Ctrl S') +
    action(
      'panel:export',
      'Download',
      state.animation
        ? '내보내기 <small>WebM, GIF, PNG</small>'
        : '내보내기 <small>PNG, SVG, WebM</small>',
    ) +
    '</div><div class="menu-group">' +
    '<div class="menu-pair">' +
    (state.comicDraft ? '' : action('rename', 'FilePenLine', '이름 변경')) +
    action('artLooks', 'Palette', '화풍 편집') +
    '</div>' +
    (state.animation
      ? ''
      : action('resize', 'Scaling', `그림 크기 <small>${doc.width} × ${doc.height} px</small>`)) +
    action('panel:board', 'PanelsTopLeft', '그림판 <small>재질과 배경색</small>') +
    '</div>'
  )
}

function insertActions(state, { action }) {
  return (
    '<div class="menu-group">' +
    sketchSources(state.currentLayer) +
    action('load:svg', 'FileCode2', '현재 그림에 SVG 추가') +
    action('load:vectorize', 'Scan', '이미지 변환 <small>도형 · 밑그림</small>') +
    '<div class="menu-photo">' +
    action('load:image', 'Images', '사진 밑그림 추가') +
    '<label class="line option">사진을 작업용으로만 추가<input type="checkbox" id="photoWorkOnly" aria-describedby="photoWorkHint"></label>' +
    '<p id="photoWorkHint" class="small">작업용 사진은 화면과 Hydraw 파일에만 남고, 내보낸 이미지와 영상에서는 빠져요.</p></div>' +
    '</div>'
  )
}

function workspaceSettings(context, controls) {
  const { state, preference } = context
  const { action, segment, checkbox } = controls
  return (
    '<div class="menu-group">' +
    '<div role="group" aria-label="화면 테마">' +
    segment({ system: '시스템', light: '라이트', dark: '다크' }, state.theme, (v) =>
      preference('theme', v),
    ) +
    '</div>' +
    '<label class="line option">배경 점 격자' +
    checkbox(state.dots, (v) => preference('dots', v)) +
    '</label>' +
    '<label class="line option">스마트 안내선' +
    checkbox(state.smartGuides, (v) => preference('smartGuides', v)) +
    '</label>' +
    (state.hasTouch ? fingerSettings(context, controls) : '') +
    action('focusMode', 'Focus', '집중 모드', '1') +
    action('panel:sound', sound.volume ? 'Volume2' : 'VolumeX', '소리 설정') +
    '</div>'
  )
}

export function exportPanel({ state: { doc } }, { action, rule, note }) {
  const preferred = sameSize(doc, defaultSize) ? 2 : 1
  const scales = [1, 2, 3]
    .map((s) => {
      const width = doc.width * s,
        height = doc.height * s
      return validSize({ width, height })
        ? `<option value="${s}" ${s === preferred ? 'selected' : ''}>${s}×　${width} × ${height} px</option>`
        : ''
    })
    .join('')
  return (
    `<h3>PNG 이미지</h3><select id="scale" aria-label="이미지 크기">${scales}</select><label class="row"><input type="checkbox" id="alpha">투명 배경</label><button class="primary" data-action="png">` +
    icon('Download', 17) +
    'PNG 저장</button>' +
    rule +
    '<div>' +
    action('svg', 'FileCode2', 'SVG 저장') +
    action('save', 'Save', 'Hydraw 파일 저장') +
    action('movie', 'Film', '과정 보기 · WebM') +
    '</div>' +
    note('SVG는 그림판과 화풍의 결을 이미지 패턴으로 포함합니다. 편집 기록은 Hydraw 파일에 보관하세요.')
  )
}

export function soundPanel({ rails }, { range, cmd, note, reopen }) {
  return (
    range(
      '효과음 볼륨',
      sound.volume * 100,
      (v) => {
        sound.volume = v / 100
        rails()
      },
      0,
      100,
      '%',
      () => sound.pop(),
    ) +
    cmd(
      sound.volume ? '음소거' : '소리 켜기',
      () => {
        sound.volume = sound.volume ? 0 : 0.5
        sound.pop()
        reopen()
      },
      'soft',
    ) +
    note('재료와 속도에 따라 달라지는 붓질 소리와 붓 씻기, 채우기 효과음을 들을 수 있어요.')
  )
}
