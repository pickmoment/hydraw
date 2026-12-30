import { defaultFeel } from './feel.js'
import { nibShape } from './nib.js'
import { icon } from '../ui/icons.js'
import { brushName, studioDetail, studios } from '../ui/tool-labels.js'
import { extrasPanel } from './extras.js'
import { sound } from '../audio/sound.js'
import { mixingTray, clearTray } from './mix.js'

const brushes = {
  round: {
    size: 64,
    width: 12,
    handle: '#765246',
    shape: 'M6 24 Q5 15 11 11 Q17 7 24 1 Q19 10 21 16 Q21 20 18 24Z',
  },
  flat: { size: 68, width: 16, handle: '#276468', shape: 'M4 24 L2 6 Q12 4 22 6 L20 24Z' },
  fine: { size: 10, width: 6, handle: '#904038', shape: 'M9 24 Q9 14 16 1 Q14 12 15 24Z' },
  dry: {
    size: 56,
    width: 16,
    handle: '#ae7536',
    shape: 'M4 24 L0 4 4 9 4 2 8 8 9 3 11 7 15 2 15 9 19 4 19 10 24 5 20 24Z',
  },
}
const paints = {
  노랑: '#f6cb38',
  주황: '#ed8632',
  다홍: '#dc483b',
  진홍: '#bd2857',
  자주: '#a54088',
  보라: '#66529f',
  파랑: '#2368b4',
  청록: '#167e89',
  초록: '#3d885c',
  황토: '#bc8e45',
  고동: '#86452f',
  먹색: '#293043',
}
const presets = {
  watercolor: [{ round: 64, flat: 68, fine: 10, dry: 56 }, 0.62, '#2368b4'],
  oil: [{ oilRound: 55, oilFlat: 74, knife: 80, scrape: 54, tube: 36 }, 0.46, '#dc483b'],
  ink: [{ ink: 44, fine: 10, dry: 54 }, 0.55, '#232531'],
  pastel: [{ pastel: 48, charcoal: 26, smudge: 60 }, 0.55, '#66529f'],
  acrylic: [{ flat: 56, round: 40, knife: 82 }, 0.45, '#167e89'],
  gouache: [{ round: 52, flat: 72 }, 0.32, '#ed8632'],
  print: [{ roller: 110, carve: 18, stamp: 90 }, 0.38, '#283244'],
  spray: [{ spray: 90, drip: 54 }, 0.45, '#bd2857'],
  mosaic: [{ glass: 70, ceramic: 70, stone: 70 }, 0.45, '#167e89'],
}
const memory = new WeakMap()
const auxiliary = new Set(['water', 'tissue', 'tape', 'peel'])
function brushesFor(wash) {
  if (!memory.has(wash)) memory.set(wash, {})
  const saved = memory.get(wash)
  const [sizes, water, color] = presets[wash.medium]
  const tip = Object.keys(sizes)[0]
  return (saved[wash.medium] ??= {
    tip,
    water,
    color,
    load: 1,
    feel: { ...defaultFeel },
    directions: {},
    sizes: { ...sizes, water: 68, tissue: 78, tape: 56, peel: 16 },
  })
}
function directionFor(wash, tip) {
  return (brushesFor(wash).directions[tip] ??= {
    brushAngle: undefined,
    followDirection: false,
    directionOffset: 0,
  })
}
function chooseTip(wash, tip) {
  const saved = brushesFor(wash)
  saved.sizes[wash.tip] = wash.size
  if (!auxiliary.has(tip)) saved.tip = tip
  wash.tip = tip
  wash.size = saved.sizes[tip]
  Object.assign(wash, directionFor(wash, tip))
}
export function chooseMedium(wash, medium) {
  const current = brushesFor(wash)
  current.sizes[wash.tip] = wash.size
  Object.assign(current, { color: wash.color, water: wash.water, load: wash.load, feel: wash.feel })
  wash.medium = medium
  const { tip, color, water, load, sizes, feel } = brushesFor(wash)
  Object.assign(wash, { tip, color, water, load, feel, size: sizes[tip] }, directionFor(wash, tip))
}
export function loadPigment(wash, color) {
  wash.color = color
  wash.load = 1
  if (auxiliary.has(wash.tip)) chooseTip(wash, brushesFor(wash).tip)
}

function brushArt(tip) {
  const { width: w, handle, shape } = brushes[tip]
  const x = 12 - w / 2
  return `<svg viewBox="0 0 50 42" aria-hidden="true">
    <defs>
      <linearGradient id="ferrule-${tip}">
        <stop stop-color="#636672"/><stop offset=".22" stop-color="#f5ede3"/>
        <stop offset=".5" stop-color="#b8b5b5"/><stop offset=".85" stop-color="#686876"/>
        <stop offset="1" stop-color="#a09c94"/>
      </linearGradient>
      <linearGradient id="hair-${tip}" x2="0" y2="1">
        <stop stop-color="var(--pigment)"/><stop offset=".32" stop-color="var(--pigment)"/>
        <stop offset=".78" stop-color="${tip === 'dry' ? '#d6a568' : '#85523b'}"/>
        <stop offset="1" stop-color="#4b3529"/>
      </linearGradient>
    </defs>
    <g transform="translate(21 2) rotate(36 12 12)">
      <rect x="${x}" y="35" width="${w}" height="34" rx="2" fill="${handle}"/>
      <path d="M${x + 2} 40v21" stroke="#ffe9bb" stroke-opacity=".44" stroke-width="1.5"/>
      <path d="${shape}" fill="url(#hair-${tip})" stroke="#372b2b" stroke-opacity=".28" stroke-width=".65"/>
      <path d="M${x + 2} 22 q-1 -7 2 -13" stroke="white" stroke-opacity=".33" fill="none"/>
      <rect x="${x}" y="23" width="${w}" height="15" fill="url(#ferrule-${tip})"/>
      <path d="M${x} 24h${w} M${x} 34h${w} M${x} 36h${w}" stroke="#2b2a34" stroke-opacity=".6" stroke-width=".8"/>
    </g>
  </svg>`
}

function symbol(path) {
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`
}
const water = symbol('M12 2C10 6 5 10 5 15a7 7 0 0 0 14 0C19 10 14 6 12 2ZM8 15q0 3 3 3')
const tissue = symbol('M2 12h20v9H2z M8 12Q8 9 5 6l5-3 4 4 4-1-2 6M7 16h10')
const sun = symbol(
  'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
)
const jar = symbol('M4 5h16l-2 16H6ZM5 11q3-2 7 0t7 0 M14 9l3-7')

const descriptions = {
  oil: '튜브로 물감을 짜고 나이프로 펴 보세요. 광원 각도를 바꾸면 붓결의 그림자가 움직입니다.',
  ink: '살짝 눌러 가는 선을 긋고, 갈필로 거친 여백을 남겨 보세요.',
  pastel: '손가락으로 문지르면 칠한 색이 섞입니다.',
  acrylic: '납작붓으로 넓게 덮고 나이프로 질감을 더해 보세요.',
  gouache: '물기를 낮추면 불투명해지고 높이면 밑색이 풀립니다.',
  print: '빈 레이어에 롤러로 칠하고 조각도로 파세요. 찍기로 원하는 곳을 누르면 좌우가 뒤집혀 찍힙니다.',
  spray: '스텐실은 처음 누른 곳에 고정됩니다. 안쪽을 문질러 채우세요.',
  mosaic: '작은 조각을 놓으려면 붓 크기와 조각 크기를 함께 줄여 보세요.',
}
const shapes = {
  knife: 'M8 22 14 6 20 2 22 8 12 22Z M10 22 4 33',
  scrape: 'M5 9H27L22 20H10Z M16 20V32',
  tube: 'M8 3H26L22 23 18 26H14L10 23Z M14 26V31H18V26',
  pastel: 'M5 24 21 3 28 9 12 30Z M16 10 23 16 17 24 10 18Z',
  charcoal: 'M7 28 20 4 26 8 13 31Z',
  roller: 'M4 4H26V15H4Z M26 9H30V19H16V31',
  carve: 'M10 16 18 2 24 6 19 20Z M11 16 4 28 11 32 18 20',
  stamp: 'M3 22H29V29H3Z M7 22 12 17 11 6Q16 0 21 6L20 17 25 22',
  spray: 'M9 12H23V31H9Z M12 12V8H19V12 M15 8V4H23 M26 3H29 M26 6H30',
  glass:
    'M3 4 15 6 13 17 2 15Z M18 3 30 7 27 16 16 13Z M5 19 16 20 15 31 3 28Z M21 17 30 20 27 30 18 27Z',
  ceramic: 'M3 3H14V14H3Z M18 3H29V14H18Z M3 18H14V29H3Z M18 18H29V29H18Z',
  stone:
    'M2 7 9 3 16 9 11 17 3 14Z M20 3 28 7 30 18 17 14Z M4 19 16 20 13 30 2 28Z M20 18 30 23 25 31 18 27Z',
}
function tipArt(tip) {
  const key = { oilRound: 'round', oilFlat: 'flat', ink: 'round' }[tip] ?? tip
  if (brushes[key]) return brushArt(key)
  if (tip === 'smudge') return icon('Hand', 26)
  if (tip === 'drip') return water
  return `<svg viewBox="-6 -3 44 40" aria-hidden="true"><path d="${shapes[tip]}" fill="var(--pigment)" fill-opacity=".62" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round" stroke-linecap="round"/></svg>`
}
function sketchControls({ state, input, toggleSketch }, { range, segment, checkbox, advanced }) {
  const w = state.wash
  const show = state.showDividers
  const count = state.doc.layers
    .filter((l) => l.visible && l.opacity)
    .reduce((sum, l) => sum + (l.dividers?.length || 0), 0)
  const mode = segment({ free: '자유', line: '선 따라', area: '영역 안' }, w.guide, (k) => {
    if (k !== 'free' && !show) toggleSketch()
    w.guide = k
    input.overlay()
  })
  const tools =
    '<div class="studio-sources"><button data-action="tool:sketch">직접 그리기</button><button data-action="load:sketch">사진 변환</button><button data-action="addSolid">입체 모형</button><button data-action="addFigure">인체 모형</button><button data-action="parts">내 부품</button></div>'
  const controls =
    `<label class="line option">밑그림 표시 · ${count}개 선${checkbox(show, toggleSketch)}</label>` +
    range(
      '선 농도',
      w.guideOpacity * 100,
      (n) => {
        w.guideOpacity = n / 100
        input.overlay()
      },
      5,
      100,
    ) +
    (w.guide === 'line'
      ? range('따라가기', w.guideStrength * 100, (n) => (w.guideStrength = n / 100), 1, 100)
      : '') +
    tools
  const note =
    w.guide === 'line'
      ? '점선 가까이에서 시작해 선을 따라 움직이세요.'
      : w.guide === 'area'
        ? '경계 지킴을 낮추면 선 너머로 살짝 번져요. 주황색은 임시 연결선이에요.'
        : ''
  return `<div class="studio-aids">
    <div class="studio-guide">${advanced('studio-guide-settings', controls, '밑그림')}${mode}</div>
    ${
      w.guide === 'area'
        ? range('경계 지킴', w.guideGuard * 100, (n) => (w.guideGuard = n / 100)) +
          range(
            '틈새 허용치',
            w.guideGap,
            (n) => {
              w.guideGap = n
              input.overlay()
            },
            0,
            32,
            'px',
          )
        : ''
    }
    ${note ? '<small>' + (count ? note : '밑그림을 열어 선을 추가하세요.') + '</small>' : ''}
  </div>`
}

function directionControl(wash, { range, $, directionMode, note }, update) {
  const shape = nibShape(wash)
  if (!shape) return ''
  const { angle, aspect, radius } = shape
  const saved = directionFor(wash, wash.tip)
  const follow = wash.followDirection
  const mode = directionMode(follow, (enabled) => {
    wash.followDirection = saved.followDirection = enabled
    update()
  })
  const change = (value) => {
    const key = follow ? 'directionOffset' : 'brushAngle'
    wash[key] = saved[key] = value
    $('.wash-direction').style.setProperty('--angle', value + 'deg')
    update()
  }
  return `<div class="wash-direction" style="--angle:${angle}deg;--aspect:${aspect};--corner:${radius}%">
    ${mode}
    ${range(follow ? '상대 각도' : '붓 방향', angle, change, 0, 180, '°')}
    ${follow ? note('0°는 획과 나란히, 90°는 직각으로 움직여요.') : ''}
  </div>`
}

function feelSettings(wash, { advanced, range, cmd, reopen, note }) {
  const { feel } = wash
  const slider = (name, key, max = 200) =>
    range(name, feel[key] * 100, (value) => (feel[key] = value / 100), 0, max)
  const reset = () => {
    Object.assign(feel, defaultFeel)
    reopen()
  }
  return advanced(
    'studio-feel',
    slider('필압 감도', 'pressure') +
      slider('속도 반응', 'speed') +
      (wash.tip === 'stamp'
        ? ''
        : slider('시작 가늘기', 'taperStart', 100) +
          slider('끝 가늘기', 'taperEnd', 100) +
          note('값이 클수록 획이 뾰족해져요. 끝 모양은 손을 뗄 때 적용돼요.')) +
      slider('질감 강도', 'texture') +
      slider('손떨림 보정', 'smoothing', 100) +
      note('펜은 필압에, 마우스와 손가락은 속도에 반응해요. 밑그림을 따라갈 때는 선에 맞춰요.') +
      cmd('터치감 초기화', reset, 'soft'),
    '터치감',
  )
}

function canvasTools({ state, input }, { cmd, range, reopen, $ }) {
  const w = state.wash
  const rotate = range('화면 회전', state.view.rotation, (n) => input.rotate(n), -180, 180, '°')
  return `<div class="studio-aids studio-canvas">
    <div class="studio-tools">
    ${['tape', 'peel']
      .map((tip) =>
        cmd(
          brushName({ tip }),
          () => {
            chooseTip(w, w.tip === tip ? brushesFor(w).tip : tip)
            input.overlay()
            reopen()
          },
          w.tip === tip ? 'active' : 'soft',
          tip === 'tape' ? '마스킹 테이프' : '테이프 떼기',
          false,
          w.tip === tip,
        ),
      )
      .join('')}
    ${cmd('모두 떼기', input.wash.guides.clear, 'soft', '테이프 모두 떼기')}
    ${cmd(
      icon('RotateCcw', 14) + ' 회전',
      () => {
        const d = $('.studio-turn')
        d.hidden = !d.hidden
        if (!d.hidden) d.scrollIntoView({ block: 'nearest' })
      },
      'soft',
      '캔버스 회전',
    )}
    </div>
    ${w.tip === 'tape' || w.tip === 'peel' ? '<small>드래그해 붙이고 떼기로 한 장씩 떼세요. 붓을 고르면 다시 칠할 수 있어요.</small>' : ''}
    <div class="studio-turn" ${state.view.rotation ? '' : 'hidden'}>${rotate}${cmd(
      '원위치',
      () => {
        input.rotate(0)
        reopen()
      },
      'soft',
    )}</div>
  </div>`
}

function swatch(medium) {
  return '<i class="material-' + medium + '"></i>' + studios[medium]
}

export function studioTitle(wash) {
  return (
    '<button type="button" class="studio-current" popovertarget="studio-media" title="화실 재료 변경">' +
    swatch(wash.medium) +
    icon('ChevronDown', 14) +
    '</button>'
  )
}

// Both the dock and the current medium open the same native light-dismiss menu.
// Choosing a medium is the only step that changes the active tool.
export function createStudioMenu(state) {
  const menu = document.createElement('div')
  menu.id = menu.className = 'studio-media'
  menu.popover = 'auto'
  menu.setAttribute('role', 'group')
  menu.setAttribute('aria-label', '화실 재료')
  document.body.append(menu)
  menu.onbeforetoggle = (event) => {
    if (event.newState !== 'open') return
    const source = event.source ?? document.activeElement
    menu.dataset.from = source.closest('#dock') ? 'dock' : 'title'
    menu.innerHTML = Object.keys(studios)
      .map((medium) => {
        const active = medium === state.wash.medium
        return `<button data-action="studio:${medium}" aria-pressed="${active}"${active ? ' class="active" autofocus' : ''}>${swatch(medium)}</button>`
      })
      .join('')
  }
  menu.onclick = (event) => {
    if (event.target.closest('button')) menu.hidePopover()
  }
}

export function washPanel(context, controls) {
  const { state, input, summary } = context
  const { cmd, range, checkbox, colorWell, reopen, $, sel } = controls
  const w = state.wash
  const { medium: m, tip } = w
  if (!state.washPreview)
    w.light = state.currentLayer.items.find((item) => item.relief)?.light ?? w.light
  const waterbased = m === 'watercolor'
  const tape = tip === 'tape' || tip === 'peel'
  function update() {
    input.overlay()
    summary()
  }
  function refresh() {
    update()
    reopen()
  }
  function select(t) {
    chooseTip(w, t)
    refresh()
  }
  function load(color) {
    loadPigment(w, color)
    refresh()
  }
  function choice(t, art) {
    const label = brushName({ medium: m, tip: t })
    return cmd(art + label, () => select(t), tip === t ? 'active' : '', label, false, tip === t)
  }
  const tips = Object.keys(presets[m][0])
  const pans = Object.entries(paints)
    .map(([label, color]) =>
      cmd(
        `<i style="--paint:${color}"></i>`,
        () => load(color),
        '',
        label,
        false,
        color === w.color.toLowerCase(),
      ),
    )
    .join('')
  function rinse() {
    sound.rinse()
    w.load = 0
    if (waterbased) {
      w.water = 1
      select('water')
    } else refresh()
  }
  const mix = mixingTray(w, controls, (color) => {
    const keyboard = $('.wash-mixer canvas').matches(':focus-visible')
    load(color)
    if (keyboard) $('.wash-mixer canvas').focus({ preventScroll: true })
  })
  const percent = (name, key) =>
    range(name, 100 * w[key], (n) => {
      w[key] = n / 100
      update()
    })
  const options = {
    oil: () =>
      percent('두께', 'thickness') +
      range(
        '광원 각도',
        w.light,
        (n) => {
          w.light = n
          input.wash.relight(n)
        },
        0,
        360,
        '°',
        () => input.wash.relight(w.light, true),
      ),
    spray: () =>
      percent('입자 밀도', 'particles') +
      '<label class="line">스텐실' +
      sel(
        '스텐실',
        { none: '없음', star: '별', circle: '원', heart: '하트' },
        w.stencil,
        (k) => (w.stencil = k),
      ) +
      '</label>',
    mosaic: () =>
      range('조각 크기', w.tileSize, (n) => (w.tileSize = n), 6, 56, 'px') +
      percent('줄눈 폭', 'grout') +
      colorWell('줄눈 색', w.groutColor, (c) => (w.groutColor = c)),
  }
  const tools = waterbased
    ? '<div class="wash-actions">' +
      choice('water', water) +
      choice('tissue', tissue) +
      cmd(sun + '말리기', input.wash.dry, '', '말리기') +
      cmd(jar + '붓 씻기', rinse, '', '붓 씻기') +
      '</div>'
    : ''
  const name = m === 'ink' ? '농담' : m === 'print' ? '잉크량' : '물감량'
  return `<div class="wash-panel" style="--pigment:${w.color}">
    ${sketchControls(context, controls)}
    <div class="wash-brushes" style="grid-template-columns:repeat(${tips.length},1fr)" role="group" aria-label="${studios[m]} 붓">
      ${tips.map((t) => choice(t, tipArt(t))).join('')}
    </div>
    ${tools}
    <div class="wash-settings">
    ${
      tip === 'stamp'
        ? ''
        : range(
            tape ? '테이프 폭' : '붓 크기',
            w.size,
            (n) => {
              w.size = n
              update()
            },
            2,
            240,
            'px',
          )
    }
    ${directionControl(w, controls, update)}
    ${percent(studioDetail[m], 'water')}
    ${percent(name, 'load')}
    ${options[m]?.() ?? ''}
    ${tape ? '' : feelSettings(w, controls)}
    </div>
    <div class="wash-palette">
      <div class="line">${colorWell('물감 색', w.color, load)}
      <span class="wash-hex">${w.color.toUpperCase()}</span>
      ${cmd(icon('Pipette', 16), input.wash.pick, '', '스포이트')}
      ${['oil', 'ink', 'gouache'].includes(m) ? cmd(sun, input.wash.dry, 'soft', '말리기') : ''}
      ${['ink', 'gouache', 'oil', 'acrylic'].includes(m) ? cmd(jar, rinse, 'soft', '붓 씻기') : ''}
      <label class="wash-auto">${checkbox(
        w.auto,
        (enabled) => {
          w.auto = enabled
          if (enabled && !w.load && !auxiliary.has(tip)) load(w.color)
        },
        false,
        '물감 자동 보충',
      )}자동 보충</label></div>
      <div class="wash-paints" role="group" aria-label="물감">${pans}</div>
    </div>
    <div class="wash-mixer">
      <div class="line"><h3>혼색판</h3>
      <small>${tip === 'tube' ? '물감량을 정하고 눌러 짜세요.' : '문질러 섞고 톡 찍어 쓰세요.'}</small>
      ${cmd(
        icon('RotateCcw', 14) + '비우기',
        () => {
          clearTray(w)
          reopen()
        },
        '',
        '혼색판 비우기',
      )}</div>
      ${mix}
    </div>
    ${canvasTools(context, controls)}
    ${extrasPanel(context, controls)}
    ${descriptions[m] ? '<small class="studio-description">' + descriptions[m] + '</small>' : ''}
  </div>`
}
