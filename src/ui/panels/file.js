import { icon } from '../icons.js'
import { sound } from '../../audio/sound.js'
import { defaultSize, validSize, sameSize } from '../../shared/dimensions.js'
import { fingerSettings } from './finger.js'
import { sketchSources } from './sketch-sources.js'

export function filePanel(context, controls) {
  const { state, preference } = context
  const { action, segment, checkbox } = controls
  const { doc } = state
  return (
    (state.animation
      ? '<div class="menu-group">' +
        action('animation:close', 'ArrowLeft', '그림으로 돌아가기') +
        action('animation:motion', 'Film', '모션과 카메라 편집')
      : state.comicDraft
        ? '<div class="menu-group">' +
          action('comicApply', 'Check', '만화에 적용') +
          action('comicCancel', 'X', '편집 취소')
        : '<div class="menu-group"><div class="menu-start">' +
          action('gallery', 'FilePlus2', '새 그림') +
          action('drawingList', 'Images', '그림 목록') +
          '</div>' +
          action('comic', 'PanelsTopLeft', '만화 만들기 <small>인스타툰 · 웹툰</small>') +
          action('animation', 'Film', '애니메이션 만들기') +
          action('load', 'FolderOpen', '프로젝트 열기 <small>.hydraw</small>', 'Ctrl O')) +
    action('save', 'Save', state.animation ? '애니메이션 파일 저장' : 'Hydraw 파일 저장', 'Ctrl S') +
    action(
      'panel:export',
      'Download',
      state.animation
        ? '내보내기 <small>WebM, GIF, PNG</small>'
        : '내보내기 <small>PNG, SVG, WebM</small>',
    ) +
    '</div><div class="menu-group"><h3>현재 그림</h3>' +
    '<div class="menu-pair">' +
    (state.comicDraft ? '' : action('rename', 'FilePenLine', '이름 변경')) +
    action('artLooks', 'Palette', '화풍 편집') +
    '</div>' +
    (state.animation
      ? ''
      : action('resize', 'Scaling', `그림 크기 <small>${doc.width} × ${doc.height} px</small>`)) +
    action('panel:board', 'PanelsTopLeft', '그림판 <small>재질과 배경색</small>') +
    '</div><div class="menu-group menu-insert"><h3>밑그림 및 파일 삽입</h3>' +
    sketchSources +
    action('load:svg', 'FileCode2', '현재 그림에 SVG 추가') +
    action('load:vectorize', 'Scan', '이미지 변환 <small>도형 · 밑그림</small>') +
    '<div class="menu-photo">' +
    action('load:image', 'Images', '사진 밑그림 추가') +
    '<label class="line option">사진을 작업용으로만 추가<input type="checkbox" id="photoWorkOnly" aria-describedby="photoWorkHint"></label>' +
    '<p id="photoWorkHint" class="small">작업용 사진은 화면과 Hydraw 파일에만 남고, 내보낸 이미지와 영상에서는 빠져요.</p></div>' +
    '</div><div class="menu-group menu-settings"><h3>작업 화면</h3>' +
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
    action('help', 'CircleHelp', '도움말 및 단축키', '?') +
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
