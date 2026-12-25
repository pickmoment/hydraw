import { drawActor, freeArms, seated } from './art-actor.js'
import { drawScene } from './art-scenes.js'
import { drawEffect, brushes } from './art-shapes.js'

const species = {
  고양이: '#ffca80',
  토끼: '#fff2e8',
  곰: '#d79869',
  사람: '#ffd4b5',
}
const choices = {
  species: ['캐릭터', ...Object.keys(species)],
  expression: [
    '표정',
    '기본',
    '행복',
    '슬픔',
    '분노',
    '당황',
    '황당',
    '졸림',
    '감동',
    '의심',
    '절망',
    '충격',
    '홍조',
  ],
  pose: [
    '자세',
    '서기',
    '인사',
    '걷기',
    '달리기',
    '앉기',
    '휴대폰',
    '커피',
    '먹기',
    '컴퓨터',
    '엎드리기',
    '좌절',
  ],
  view: ['방향', '정면', '왼쪽', '오른쪽', '뒷모습'],
  eyes: ['눈', '점눈', '동그란 눈', '처진 눈', '반달눈'],
  mouth: ['기본 입', '미소', '무표정', '벌린 입'],
  face: ['얼굴형', '둥근 얼굴', '계란형', '각진 얼굴'],
  build: ['비율', '2등신', '3등신', '5등신'],
  hair: ['머리', '단발', '장발', '곱슬머리', '묶은 머리', '짧은 머리'],
  outfit: ['의상', '맨투맨', '정장', '잠옷', '교복', '멜빵'],
  accessory: ['장식', '없음', '안경', '모자', '리본', '가방'],
  scene: [
    '장소',
    '침실',
    '거실',
    '주방',
    '회사',
    '교실',
    '카페',
    '지하철',
    '공원',
    '바닷가',
    '거리',
    '꽃밭',
    '우주',
    '단색',
  ],
  time: ['시간', '아침', '낮', '저녁', '밤'],
  effect: [
    '효과',
    '집중선',
    '속도선',
    '충격파',
    '망점',
    '사선',
    '그물무늬',
    '떨림선',
    '핏줄',
    '땀방울',
    '반짝임',
    '수면',
    '먹구름선',
    '홍조',
    '눈물',
    '영혼 이탈',
    '하트',
  ],
}
const colors = {
  fur: '털 색',
  shirt: '의상 색',
  hairColor: '머리색',
  ink: '선 색',
  tint: '바탕색',
  color: '효과 색',
}
const toggles = {
  silhouette: '실루엣',
  trail: '잔상',
  flip: '좌우 반전',
  outline: '선화만',
  simple: '단순화',
}
const numbers = {
  tilt: ['고개 각도 °', -24, 24],
  armL: ['왼팔 각도 °', -120, 120],
  armR: ['오른팔 각도 °', -120, 120],
  legL: ['왼다리 각도 °', -28, 28],
  legR: ['오른다리 각도 °', -28, 28],
  weight: ['선 굵기', 1, 9],
  density: ['밀도', 1, 100],
  length: ['길이', 1, 100],
  angle: ['각도', -180, 180],
  strength: ['진하기', 1, 100],
}
const defaults = {
  actor: {
    species: '고양이',
    expression: '기본',
    pose: '서기',
    view: '정면',
    eyes: '점눈',
    hair: '단발',
    mouth: '미소',
    face: '둥근 얼굴',
    build: '2등신',
    outfit: '맨투맨',
    accessory: '없음',
    fur: species.고양이,
    shirt: '#5bbcae',
    hairColor: '#574051',
    ink: '#392d40',
    weight: 4,
    tilt: 0,
    armL: 0,
    armR: 0,
    legL: 0,
    legR: 0,
    silhouette: false,
    trail: false,
  },
  background: {
    scene: '침실',
    time: '아침',
    tint: '#ffebcd',
    flip: false,
    outline: false,
    simple: false,
  },
  effect: {
    effect: '집중선',
    density: 65,
    length: 60,
    angle: 0,
    color: '#3e354d',
    strength: 100,
    weight: 4,
  },
}

export const artDefaults = (type) => ({ type, ...defaults[type] })

const aliases = {
  species: { 모모: '고양이', 토리: '토끼', 곰돌: '곰', 인물: '사람', 남자: '사람', 여자: '사람' },
  expression: {
    무표정: '기본',
    웃음: '행복',
    기쁨: '행복',
    미소: '행복',
    짜증: '분노',
    화남: '분노',
    울음: '슬픔',
    놀람: '충격',
    식은땀: '당황',
    졸린: '졸림',
    피곤: '졸림',
    부끄러움: '홍조',
  },
  pose: {
    달려: '달리기',
    뛰기: '달리기',
    달리는: '달리기',
    앉아: '앉기',
    손흔들기: '인사',
    스마트폰: '휴대폰',
    핸드폰: '휴대폰',
    노트북: '컴퓨터',
    밥: '먹기',
    잠자기: '엎드리기',
  },
  scene: {
    사무실: '회사',
    회의실: '회사',
    학교: '교실',
    집: '거실',
    식당: '주방',
    바다: '바닷가',
    바닷길: '바닷가',
    골목: '거리',
    도시: '거리',
    버스: '지하철',
    산책: '공원',
    암흑: '우주',
  },
  time: { 새벽: '아침', 오후: '낮', 노을: '저녁', 야경: '밤' },
  effect: {
    화남: '핏줄',
    땀: '땀방울',
    당황: '땀방울',
    반짝: '반짝임',
    스크린톤: '망점',
    잠: '수면',
    좌절: '먹구름선',
    눈물폭포: '눈물',
    충격: '충격파',
    떨림: '떨림선',
  },
}
const fields = {
  actor: [
    'species',
    'expression',
    'pose',
    'view',
    'eyes',
    'hair',
    'outfit',
    'accessory',
    'face',
    'build',
  ],
  background: ['scene', 'time'],
  effect: ['effect'],
}

export function matchArt(type, label) {
  const compact = String(label).replace(/\s/g, '')
  const match = {}
  for (const key of fields[type] || []) {
    const candidates = choices[key].slice(1).map((value) => [value.replaceAll(' ', ''), value])
    candidates.push(...Object.entries(aliases[key] || {}))
    const found = candidates
      .sort((a, b) => b[0].length - a[0].length)
      .find(([token]) => compact.includes(token))
    if (found) match[key] = found[1]
  }
  if (match.species) match.fur = species[match.species]
  return match
}

export const resolveArt = (type, label) => ({ ...artDefaults(type), ...matchArt(type, label) })

export function artControls(item, change) {
  const host = document.createElement('div')
  host.className = 'comic-art'
  const values = { ...defaults[item.type], ...item }
  for (const key of Object.keys(defaults[item.type])) {
    if ((key === 'hair' || key === 'hairColor') && values.species !== '사람') continue
    if (key === 'mouth' && values.expression !== '기본') continue
    if (['armL', 'armR'].includes(key) && !freeArms(values.pose)) continue
    if (['legL', 'legR'].includes(key) && seated(values.pose)) continue
    if (
      item.type === 'effect' &&
      ['length', 'density'].includes(key) &&
      !['집중선', '속도선', '충격파', '먹구름선', '망점', '사선', '그물무늬'].includes(values.effect)
    )
      continue
    if (
      item.type === 'background' &&
      (values.scene === '단색' ? key !== 'tint' && key !== 'scene' : key === 'tint')
    )
      continue
    const label = document.createElement('label')
    const input = document.createElement(choices[key] ? 'select' : 'input')
    if (choices[key]) {
      const [name, ...options] = choices[key]
      label.textContent = name
      for (const value of options) input.add(new Option(value, value))
    } else if (colors[key]) {
      label.textContent = key === 'fur' && values.species === '사람' ? '피부색' : colors[key]
      input.type = 'color'
    } else if (toggles[key]) {
      label.textContent = toggles[key]
      input.type = 'checkbox'
      input.checked = values[key]
    } else {
      const [name, min, max] = numbers[key]
      label.textContent = name
      Object.assign(input, { type: 'number', min, max })
    }
    input.setAttribute('aria-label', label.textContent)
    input.value = values[key]
    input.onchange = () => {
      if (input.type === 'number' && (!input.value || !input.checkValidity())) {
        input.value = values[key]
        return
      }
      const value =
        input.type === 'checkbox'
          ? input.checked
          : input.type === 'number'
            ? input.valueAsNumber
            : input.value
      change(key === 'species' ? { species: value, fur: species[value] } : { [key]: value })
    }
    label.append(input)
    host.append(label)
  }
  return host
}

export function drawArt(ctx, item) {
  const { type, w, h } = item
  if (!(w > 0 && h > 0)) return
  const style = { ...defaults[type], ...item }
  ctx.save()
  try {
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.clip()
    if (type === 'actor') {
      const scale = Math.min(w / 240, h / 280)
      ctx.translate(w / 2, h / 2)
      ctx.scale(scale, scale)
      ctx.translate(-120, -140)
      drawActor(ctx, style, brushes(ctx, style.ink, style.weight, false, style.silhouette))
    } else if (type === 'background') drawScene(ctx, style)
    else if (type === 'effect') drawEffect(ctx, style)
  } finally {
    ctx.restore()
  }
}
