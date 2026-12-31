export const fileMenuTitle = (state) =>
  state.animation ? '애니메이션 메뉴' : state.comicDraft ? '만화 컷 메뉴' : '그림 메뉴'

export const drawModes = { free: '자유곡선', line: '직선', bezier: '베지어' }
export const sketchModes = { ...drawModes, ruler: '자 도구' }
export const rulerKinds = {
  straight: '직선자',
  triangle: '삼각자',
  shape: '도형자',
  curve: '곡선자',
  perspective: '투시자',
}
export const sketchModeLabel = (s) =>
  s.dividerMode === 'ruler' ? rulerKinds[s.ruler.kind] : sketchModes[s.dividerMode]
export const fillModes = { solid: '단색', linear: '선형', radial: '방사형' }
export const fillScopes = { all: '전체 표시 레이어', current: '현재 레이어', custom: '지정 레이어' }
export const fillBoundaries = { sketch: '밑그림', art: '그림', both: '모두' }
export const tools = {
  transform: '선택',
  sketch: '밑그림',
  pen: '펜',
  fill: '채우기',
  touch: '붓결',
  text: '텍스트',
  wash: '화실',
  eraser: '지우개',
}
export const dockTools = Object.keys(tools).filter((tool) => tool !== 'touch')
export function toolTitle(tool) {
  return tool === 'fill' || tool === 'touch' ? '채색' : tools[tool]
}
export const washTips = {
  round: '둥근붓',
  flat: '납작붓',
  fine: '세필붓',
  dry: '마른붓',
  water: '물붓',
  tissue: '휴지',
  oilRound: '둥근붓',
  oilFlat: '납작붓',
  knife: '나이프',
  scrape: '긁기',
  tube: '튜브',
  ink: '먹붓',
  pastel: '파스텔',
  charcoal: '목탄',
  smudge: '손가락',
  roller: '롤러',
  carve: '조각도',
  stamp: '찍기',
  spray: '분사',
  drip: '흘림',
  glass: '유리',
  ceramic: '도자기',
  stone: '돌',
  tape: '테이프',
  peel: '떼기',
}

export const studios = {
  watercolor: '수채화',
  oil: '유화',
  ink: '동양화',
  pastel: '파스텔·목탄',
  acrylic: '아크릴화',
  gouache: '과슈',
  print: '판화',
  spray: '스프레이',
  mosaic: '모자이크',
}
export const studioDetail = {
  watercolor: '물기',
  oil: '혼색',
  ink: '번짐',
  pastel: '거칠기',
  acrylic: '캔버스 결',
  gouache: '물기',
  print: '잉크 얼룩',
  spray: '분사 거리',
  mosaic: '색 변화',
}
export function brushName({ medium, tip }) {
  return medium === 'ink' && tip === 'dry' ? '갈필' : washTips[tip]
}
