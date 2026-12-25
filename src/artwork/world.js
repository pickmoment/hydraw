import { nature } from './world-nature.js'
import { architecture } from './world-architecture.js'
import { objects } from './world-objects.js'
import { decoration } from './world-decoration.js'

export const world = [...nature, ...architecture, ...objects, ...decoration]

// Presets use a common 100-unit drawing square. Each piece remains selectable.
function preset(category, id, name, width, tags, pieces) {
  const assembly = pieces.map(([part, x, y, w, align = 0.5]) => ({
    id: 'w-' + part,
    x: x / 100,
    y: y / 100,
    w: w / 100,
    align,
  }))
  world.push({ id: 'w-' + id, name, width, category, section: '조합', tags, assembly })
}

preset('자연', 'wildflower', '들꽃 한 송이', 0.2, '데이지 꽃 줄기 잎', [
  ['daisy', 50, 51, 46, 1],
  ['stem', 50, 51, 32, 0],
])
preset('자연', 'potted-tulip', '튤립 화분', 0.16, '봄 꽃 잎 줄기', [
  ['tulip', 50, 36, 28, 1],
  ['stem', 50, 36, 26, 0],
  ['pot', 50, 71.36, 30, 0],
])
preset('자연', 'oak', '참나무', 0.32, '나무 활엽수 잎 기둥', [
  ['crown', 50, 63, 82, 1],
  ['trunk', 50, 63, 22, 0],
])
preset('자연', 'fir', '전나무', 0.25, '나무 소나무 크리스마스 숲', [
  ['pine', 50, 72, 58, 1],
  ['trunk', 50, 72, 17, 0],
])
preset('자연', 'forest-mushroom', '점박이 버섯', 0.16, '숲 버섯 갓 기둥', [
  ['toadstool', 50, 52, 80, 1],
  ['mushroom', 50, 52, 33, 0],
])
preset('자연', 'shower', '소나기', 0.26, '구름 빗줄기 비 날씨', [
  ['cloud', 50, 27, 90],
  ['rain', 50, 74, 70],
])
preset('건물', 'house', '다락방 집', 0.47, '주택 단층집 지붕 문 창문', [
  ['facade', 50, 40, 80, 0],
  ['gable', 50, 40, 98, 1],
  ['attic', 50, 29.36, 12],
  ['front-door', 50, 90, 20, 1],
  ['pane', 26, 60, 16],
  ['pane', 74, 60, 16],
])
preset('건물', 'villa', '이층 양옥집', 0.39, '주택 이층집 창문', [
  ['townhouse', 50, 30, 60, 0],
  ['hip', 50, 30, 74, 1],
  ['arched-door', 50, 93.75, 14, 1],
  ['curtain', 34, 45, 22],
  ['curtain', 66, 45, 22],
  ['pane', 32, 77, 12],
  ['pane', 68, 77, 12],
])
preset('건물', 'castle', '깃발 달린 성탑', 0.17, '성문 성 망루 탑', [
  ['tower', 50, 50, 20, 0],
  ['spire', 50, 50, 24, 1],
  ['pennant', 56.5, 20.24, 13, 1],
  ['arched', 50, 62, 6.5],
  ['gate', 50, 90, 10, 1],
])
preset('건물', 'cafe', '골목 카페', 0.43, '가게 상점 차양 간판', [
  ['shop', 50, 30, 81, 0],
  ['awning', 50, 30, 90, 1],
  ['sign', 50, 37, 36],
  ['front-door', 74.3, 84, 20, 1],
])
preset('건물', 'beacon', '해안 등대', 0.19, '바다 항구 등대 불빛', [
  ['lighthouse', 50, 30, 30, 0],
  ['lantern', 50, 30, 34, 1],
  ['arched-door', 50, 90, 9, 1],
])
for (const [body, name] of [
  ['car', '자동차'],
  ['van', '버스'],
  ['truck', '트럭'],
  ['train', '기차'],
]) {
  preset('소품', body + '-ride', name, 0.37, '탈것 바퀴 교통수단', [
    [body, 50, 60, 100, 1],
    ['wheel', 22, 60, 22],
    ['wheel', 78, 60, 22],
  ])
}
preset('소품', 'yacht', '돛단배', 0.25, '바다 배 요트 돛', [
  ['boat', 50, 71, 93, 0],
  ['sail', 50, 71, 77.5, 1],
])
preset('소품', 'ice-cream', '아이스크림', 0.15, '콘 디저트 여름', [
  ['scoop', 50, 39, 50, 1],
  ['cone', 50, 39, 40, 0],
])
preset('소품', 'coffee', '따뜻한 커피', 0.15, '카페 머그잔 컵 김', [
  ['mug', 50, 67, 83],
  ['steam', 37, 17, 30],
])
preset('장식', 'gift', '리본 선물', 0.18, '상자 축하 생일', [
  ['present', 50, 32, 72, 0],
  ['bow', 50, 32, 40, 1],
])
