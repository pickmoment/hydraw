import { drawModes as modes, sketchModes } from '../tool-labels.js'
import { newRuler } from '../../input/sketch-ruler.js'
import { rulerSettings } from './ruler.js'
import { reduceOptions } from './nodes.js'
import { penPresets, presetPen } from '../../geometry/pen-style.js'
import { penOutline } from '../../geometry/pen.js'
import { grainPattern, inkTexture } from '../../scene/pencil.js'
import { refresh } from '../../scene/source.js'
import { brushPresets } from './brush-presets.js'
import { defaultPerspective } from '../../input/perspective.js'
import { sketchSources } from './sketch-sources.js'
import { icon } from '../icons.js'
import { layerEditable } from '../../scene/hierarchy.js'

// Draw the samples with the same nib, pressure response, opacity and
// grain used by the canvas. Cache the outlines across panel refreshes.
const spines = {
  round: 'M12 44 C43 7 62 11 83 32 S123 61 164 17',
  pencil: 'M9 42 Q64 2 92 16 C110 26 36 52 67 50 S131 25 166 23',
  fountain: 'M8 48 L48 13 L86 42 L128 20 L167 43',
  taper: 'M6 56 C33 26 57 7 79 28 S118 68 171 17',
  flat: 'M16 45 C77 -43 44 96 99 32 C144 -22 111 83 161 24',
  marker: 'M24 38 Q74 16 101 31 T153 28',
  highlight: 'M10 41 L166 23',
}
const samples = new Map()
const bezierHelp = '점을 찍거나 드래그해 굽힙니다. 첫 점을 누르면 닫히고 Enter로 완료합니다.'

function sample(tip) {
  if (samples.has(tip)) return samples.get(tip)
  const pen = presetPen(tip)
  const points = [0.15, 0.85, 0.56, 0.1].map((p, i) => ({ x: i * 50, y: 0, t: i * 40, p }))
  const d = penOutline({ ...pen, spine: spines[tip], points })
  const grain = pen.penStyle.grain
  const id = 'brush-grain-' + tip
  const defs = grain ? `<defs>${grainPattern(id, 'currentColor', grain, inkTexture(pen))}</defs>` : ''
  const fill = grain ? `url(#${id})` : 'currentColor'
  const svg = `<svg aria-hidden="true" viewBox="0 0 176 64">${defs}<path d="${d}" fill="${fill}" opacity="${pen.opacity}"/></svg>`
  samples.set(tip, svg)
  return svg
}

export function dividerSnapOption({ state: s, input }, { checkbox }) {
  return (
    '<label class="line option">끝점 자동 맞춤' +
    checkbox(s.snapDividers, (enabled) => {
      s.snapDividers = enabled
      s.dividerSnapPoint = null
      input.overlay()
    }) +
    '</label>'
  )
}

function perspectiveSettings({ state: s, input, close, notify }, { segment, cmd, row, note }) {
  const count = s.perspective.length
  let html =
    '<h3>투시 자</h3>' +
    segment({ 0: '끔', 1: '1점', 2: '2점', 3: '3점' }, String(count), (k) => {
      if (Number(k) !== count) s.perspective = defaultPerspective(Number(k))
      if (s.picking === 'vanishing') {
        s.picking = false
        notify('')
      }
      input.overlay()
    })
  if (count) {
    html += row(
      s.perspective
        .map((_, i) =>
          cmd(
            count === 1 ? '소실점 지정' : '소실점 ' + (i + 1),
            () => {
              s.hand = false
              s.picking = 'vanishing'
              s.vanishingIndex = i
              close()
              input.overlay()
              notify('캔버스에서 소실점 위치를 지정하세요. Esc로 취소합니다.')
            },
            'soft grow',
          ),
        )
        .join(''),
    )
    html += note(
      '소실점 방향' +
        (count === 1 ? '과 수평·수직' : count === 2 ? '과 수직' : '') +
        '에 직선을 맞춥니다. 보조선은 채색과 내보내기에 포함되지 않습니다.',
    )
  }
  return html + note('Shift를 누르면 15° 간격으로 맞춥니다.')
}

function sketchTools({ state: s, input }, { cmd, range, note, row, checkbox }) {
  const task = s.sketchTask
  const action = input.sketch.action
  const button = (name, label, disabled = false, style = 'soft') =>
    cmd(label, () => action(name), style + ' grow', '', disabled)
  const option = (name, key) =>
    '<label class="line option">' +
    name +
    checkbox(s[key], (v) => {
      s[key] = v
    }) +
    '</label>'
  function slider(name, key, min, max, unit = ' px') {
    return range(
      name,
      s[key],
      (v) => {
        s[key] = v
      },
      min,
      max,
      unit,
      () => action('refresh'),
    )
  }
  if (!task) {
    const disabled =
      !s.showDividers || !s.currentLayer.dividers?.length || !layerEditable(s.currentLayer)
    return (
      (s.dividerMode === 'free'
        ? option('길게 멈춰 도형 보정', 'holdShape') +
          note('직선·호·원·타원, 삼각형부터 팔각형까지, 별과 하트를 그린 뒤 0.5초 멈추세요.')
        : '') +
      row(button('gaps', '틈새 찾기', disabled) + button('sweep', '쓸어 선택', disabled)) +
      note(
        '임시 지우개를 점선까지 끌어 지우세요.' +
          (Object.values(s.keys).includes('X') ? '' : ' X를 누른 동안에도 지울 수 있어요.'),
      )
    )
  }
  let body = ''
  if (task.mode === 'gaps') {
    body =
      '<h3>틈새 찾기 · ' +
      task.bridges.length +
      '곳</h3>' +
      slider('틈새 거리', 'sketchGap', 1, 32) +
      note('주황색 점을 누르면 초록색 선으로 틈을 연결해요. 빨간 점은 연결할 곳이 없는 끝점이에요.') +
      button('apply', '작은 틈 모두 연결', !task.bridges.length, 'primary')
  } else if (task.mode === 'sweep') {
    const empty = !task.indices.size
    body =
      '<h3>쓸어 선택 · ' +
      task.indices.size +
      '개</h3>' +
      note('점선을 가로질러 쓸면 선택되고, 한 번 더 누르면 선택이 풀려요.') +
      slider('단순화 강도', 'simplify', 1, 100, '%') +
      row(button('reduce', '노드 줄이기', empty) + button('align', '끝점 맞추기', empty)) +
      slider('짧은 선 기준', 'shortGuide', 0, 64) +
      button('clean', '중복선과 짧은 선 정리', empty) +
      note(
        '선택한 선 중 완전히 겹치는 복사본과 기준보다 짧은 선을 찾아요. 0으로 두면 중복선만 정리해요.',
      )
    if (task.kind)
      body +=
        note(
          (task.kind === 'reduce' ? task.count + ' · ' : '') +
            (task.kind === 'clean' ? '빨간 선을 삭제합니다.' : '초록색으로 표시된 선으로 변경합니다.'),
        ) + row(button('back', '뒤로') + button('apply', '적용', !task.changes.size, 'primary'))
  } else if (task.mode === 'extend') {
    body =
      option('부드럽게 연결', 'smoothJoin') +
      note(
        '초록색 끝점에서 드래그하세요. 끝점 자동 맞춤이 켜져 있으면 다른 선 끝에 이어 붙이거나 반대쪽 끝에 연결해 닫을 수 있어요.',
      )
  } else
    body = note(
      task.mode === 'split'
        ? '선을 나눌 위치를 누르세요.'
        : '선 위에서 시작하고 같은 선 위에서 끝내세요. 닫힌 선은 짧은 쪽이 바뀌어요.',
    )
  return '<section class="stack" data-sketch-tools>' + body + button('done', '편집 종료') + '</section>'
}

export function sketchSettings(context, controls) {
  const { state: s, input } = context
  const { cmd, segment, note, reopen } = controls
  function change(mode, erase = false) {
    if (s.curve) input.curve.finish()
    input.sketch.clear()
    s.dividerMode = mode
    s.eraseDivider = erase
    if (mode === 'ruler' && !erase) {
      s.ruler ??= newRuler(s)
      if (!s.showDividers) context.toggleSketch()
    }
    input.overlay()
  }
  const insert =
    '<section class="sketch-insert"><h3>밑그림 추가</h3>' +
    sketchSources(s.currentLayer) +
    `<button class="soft" data-action="load:sketch">${icon('Scan', 16)}이미지로 밑그림 만들기</button></section>`
  let body = s.fromStudio ? '<button class="soft" data-action="tool:wash">화실로 돌아가기</button>' : ''
  if (!s.showDividers) body += '<button class="soft" data-action="toggleSketch">밑그림 선 표시</button>'
  body +=
    '<div class="segment">' +
    cmd(
      '밑그림 선',
      () => {
        change(s.dividerMode)
        reopen()
      },
      s.eraseDivider ? '' : 'active',
      '',
      false,
      !s.eraseDivider,
    ) +
    cmd(
      '밑그림 선 지우기',
      () => {
        change(s.dividerMode, true)
        reopen()
      },
      s.eraseDivider ? 'active' : '',
      '',
      !s.showDividers,
      s.eraseDivider,
    ) +
    '</div>'
  if (s.eraseDivider)
    return (
      body +
      segment({ normal: '기본', section: '교차점까지' }, s.eraseSection ? 'section' : 'normal', (k) => {
        input.sketch.clear()
        s.eraseSection = k === 'section'
        input.overlay()
      }) +
      (s.eraseSection
        ? '<label class="line option">나뉘지 않은 선도 지우기' +
          controls.checkbox(s.eraseUnsplit, (enabled) => {
            s.eraseUnsplit = enabled
            input.sketch.clear()
            input.overlay()
          }) +
          '</label>'
        : '') +
      note(
        s.eraseSection
          ? '누른 곳에서 양쪽으로 가장 가까운 교차점이나 선 끝까지 지워요. 빨간 선 위에서 손을 떼면 지워지고, 밖에서 떼면 취소돼요.'
          : '점선을 짧게 누르면 한 획이 지워져요. 일부만 지우려면 그 부분을 문지르세요. 이미 칠한 색은 유지됩니다.',
      ) +
      insert
    )
  body += segment(sketchModes, s.dividerMode, (k) => change(k))
  const alignment =
    '<label class="line option">스마트 안내선' +
    controls.checkbox(s.smartGuides, (enabled) => {
      context.preference('smartGuides', enabled)
      input.overlay()
    }) +
    '</label>'
  if (s.dividerMode === 'ruler')
    return (
      body +
      rulerSettings(context, controls, () => perspectiveSettings(context, controls)) +
      alignment +
      insert
    )
  if (s.sketchTask)
    return (
      body +
      sketchTools(context, controls) +
      (s.sketchTask.mode === 'extend' ? dividerSnapOption(context, controls) : '') +
      insert
    )
  if (s.dividerEdit) body += reduceOptions([s.dividerEdit], context, controls)
  else if (s.dividerMode !== 'bezier')
    body += note('점선을 짧게 누르면 노드를 옮기거나 빠른 편집 메뉴를 열 수 있어요.')
  body += dividerSnapOption(context, controls) + alignment
  if (s.dividerMode !== 'bezier') body += sketchTools(context, controls)
  body += note(
    '현재 레이어에 점선을 그려요. 채우기에서 ‘밑그림’이나 ‘모두’를 고르면 점선이 채색 영역을 나눠요.',
  )
  if (s.dividerMode === 'bezier') body += note(bezierHelp)
  if (s.dividerMode === 'line') body += perspectiveSettings(context, controls)
  return body + insert
}

function traceOption(
  { state: s, input, toggleSketch, preference },
  { checkbox, reopen, $, note, sel, segment, range },
  available,
) {
  const toggle = checkbox(
    s.tracing,
    (enabled) => {
      if (s.curve) input.curve.finish()
      input.sketch.clear()
      s.traceMode = enabled
      if (enabled && !s.showDividers) toggleSketch()
      else {
        input.overlay()
        reopen()
      }
      $('.trace-option input')?.focus({ preventScroll: true })
    },
    !available && !s.tracing,
  )
  const add = available ? '' : '<button data-action="parts">내 부품</button>'
  const line = `<div class="line trace-option"><label class="row option">${toggle}따라 그리기</label>${add}</div>`
  if (!s.tracing) return line
  const scope = sel(
    '참조 범위',
    { all: '전체 표시 레이어', current: '현재 레이어' },
    s.traceScope,
    (next) => {
      preference('traceScope', next)
      input.sketch.clear()
      input.overlay()
      reopen()
    },
  )
  return (
    line +
    segment(
      { connected: '연결선', whole: '한 획', section: '교차점까지', assist: '손 보정' },
      s.traceStyle,
      (k) => {
        s.traceStyle = k
        input.sketch.clear()
        input.overlay()
      },
    ) +
    (s.traceStyle === 'assist'
      ? range(
          '따라 그리기 강도',
          s.traceStrength * 100,
          (v) => {
            s.traceStrength = v / 100
          },
          0,
          100,
        )
      : '') +
    `<label class="ref-scope"><h3>참조 범위</h3>${scope}</label>` +
    note(
      s.traceLayers.length
        ? {
            connected: '점선을 누르면 같은 레이어에서 교차하거나 맞닿아 이어진 선을 모두 그려요.',
            whole: '파란 점선을 누르면 현재 레이어에 같은 모양의 획을 그려요.',
            section: '같은 레이어의 교차점까지 그려요. 나뉘지 않은 선은 한 획 전체를 그려요.',
            assist:
              '점선 가까이에서 시작하세요. 100%에서는 손이 멀어져도 펜 중심선이 처음 짚은 점선에 고정돼요.',
          }[s.traceStyle]
        : '참조 범위에 보이는 밑그림이 없어요.',
    )
  )
}

export function penSettings(context, controls, item, batch) {
  const { state: s, input, commit, paint, compactPen } = context
  const { cmd, segment, range, sel, row, note, reopen, advanced } = controls
  const drawing = !item
  const settings = item ?? s.pen
  const style = settings.penStyle
  const shared = (key) => (batch?.some((i) => i.penStyle[key] !== style[key]) ? null : style[key])
  function update(changes, styleChanges) {
    for (const target of batch ?? [settings]) {
      if (styleChanges) target.penStyle = { ...target.penStyle, ...styleChanges }
      Object.assign(target, changes)
      if (item) refresh(target)
    }
    paint()
    if (item || s.curve) input.overlay()
    else input.updateDrawingCursor()
  }
  const end = () => {
    if (item) commit()
  }
  function choose(key, value) {
    update(null, { [key]: value })
    end()
    reopen()
  }
  function slider(label, key, min = 0, max = 100, unit = '%', scale = 100) {
    return range(
      label,
      settings[key] * scale,
      (v) => update({ [key]: v / scale }),
      min,
      max,
      unit,
      end,
      batch?.some((i) => i[key] !== settings[key]),
    )
  }
  function styleSlider(label, key, min = 0, max = 100, unit = '%', scale = 100) {
    return range(
      label,
      (style[key] ?? 0) * scale,
      (v) => update(null, { [key]: v / scale }),
      min,
      max,
      unit,
      end,
      batch?.some((i) => i.penStyle[key] !== style[key]),
    )
  }
  const hasGuides = drawing && s.doc.layers.some((layer) => layer.dividers?.length)
  const trace = drawing ? traceOption(context, controls, hasGuides) : ''
  const showTrace = hasGuides || s.tracing
  const canDraw = drawing && !s.tracing
  const mode = canDraw
    ? segment(modes, s.pen.penMode, (k) => {
        if (s.curve) input.curve.finish()
        s.pen.penMode = k
        input.overlay()
      })
    : ''
  const curveHint = canDraw && s.pen.penMode === 'bezier' ? note(bezierHelp) : ''
  const activeTip = batch?.some((i) => i.tip !== settings.tip) ? null : settings.tip
  const kinds =
    (activeTip === null ? note('펜 종류 · 혼합') : '') +
    '<div class="pen-kinds" role="group" aria-label="펜 종류">' +
    Object.entries(penPresets)
      .map(([tip, { label }]) =>
        cmd(
          sample(tip) + label,
          () => {
            const { size, opacity, penStyle } = presetPen(tip)
            update({ tip, ...(!batch ? { opacity } : {}), ...(drawing ? { size } : {}) }, penStyle)
            end()
            reopen()
          },
          tip === activeTip ? 'active' : '',
          label,
          false,
          tip === activeTip,
        ),
      )
      .join('') +
    '</div>'
  const width = slider(drawing ? '굵기' : '선 굵기', 'size', 1, 180, ' px', 1)
  const opacity = slider('불투명도', 'opacity', 1)
  const quick = `<div class="pen-quick"><div class="pen-values">${width}${opacity}</div>${kinds}</div>`
  let body = compactPen
    ? quick + mode + (showTrace ? trace : '')
    : trace + mode + curveHint + kinds + width + opacity
  let details = compactPen && !showTrace ? trace : ''
  if (!s.tracing && settings.penMode === 'free' && (!batch || batch.every((i) => i.penMode === 'free')))
    details += slider('손떨림 보정', 'smoothing')
  details +=
    '<h3>선 모양</h3>' +
    segment({ solid: '실선', dash: '파선', dot: '점선' }, shared('dash'), (k) => {
      update(null, { dash: k })
      end()
    })
  details += row(
    (shared('dash') === 'dot'
      ? ''
      : sel('선 끝', { round: '둥근 끝', butt: '평평한 끝', square: '사각 끝' }, shared('cap'), (v) =>
          choose('cap', v),
        )) +
      sel(
        '연결 모양',
        { round: '둥근 연결', miter: '각진 연결', bevel: '깎은 연결' },
        shared('join'),
        (v) => choose('join', v),
      ),
  )
  details +=
    '<h3>펜촉과 필압</h3>' +
    range(
      '납작함',
      (1 - style.aspect) * 100,
      (v) => {
        update(null, { aspect: (100 - v) / 100 })
        controls.$('.pen-direction').hidden = !v
      },
      0,
      95,
      '%',
      end,
      batch?.some((i) => i.penStyle.aspect !== style.aspect),
    ) +
    `<div class="stack pen-direction"${shared('aspect') === 1 ? ' hidden' : ''}>` +
    controls.directionMode(shared('followDirection'), (enabled) => {
      update(null, { followDirection: enabled })
      end()
    }) +
    (style.followDirection
      ? styleSlider('상대 각도', 'directionOffset', 0, 180, '°', 1) +
        note('납작한 펜촉이 0°에서는 획과 나란히, 90°에서는 직각으로 움직여요.')
      : styleSlider('펜촉 각도', 'nibAngle', 0, 180, '°', 1)) +
    '</div>' +
    styleSlider('필압 감도', 'sensitivity') +
    styleSlider('최소 굵기', 'minimum', 1) +
    styleSlider('시작 가늘기', 'taperStart') +
    styleSlider('끝 가늘기', 'taperEnd') +
    '<h3>표면 질감</h3>' +
    styleSlider(settings.tip === 'fountain' ? '잉크 농담' : '질감', 'grain') +
    styleSlider('거칠기', 'roughness')
  if (settings.tip === 'fountain') {
    details += styleSlider('선 떨림', 'wobble')
    if (style.dash === 'solid') details += styleSlider('잉크 끊김', 'skips')
  }
  const extra = advanced('pen-properties', details) + (drawing ? brushPresets(context, controls) : '')
  body += compactPen ? `<div class="pen-extras">${extra}</div>${curveHint}` : extra
  if (canDraw && s.pen.penMode === 'line') body += perspectiveSettings(context, controls)
  return body
}
