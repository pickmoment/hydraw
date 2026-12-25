export { parseScript, sampleScript } from './speech-script.js'

const bubbles = {
  round: '둥근 대화',
  caption: '네모 설명',
  thought: '구름 생각',
  shout: '고함',
  whisper: '점선 속삭임',
  nervous: '떨리는 말',
  plain: '글자만',
  chat: '채팅',
}
const sounds = {
  impact: '이중 외곽선',
  slant: '기울임',
  arch: '부채꼴',
  shake: '흔들림',
  grow: '점점 크게',
  shadow: '입체 그림자',
}
const ink = '#242235'

export function speechDefaults(type, text) {
  const sound = type === 'sound'
  return {
    type,
    text: text ?? (sound ? '쾅!' : '안녕!'),
    style: sound ? 'impact' : 'round',
    fontSize: sound ? 64 : 36,
    fontWeight: sound ? 900 : 600,
    align: 'center',
    color: sound ? '#ffcc48' : ink,
    fill: '#ffffff',
    outline: ink,
    stroke: sound ? 6 : 3,
    padding: sound ? 6 : 16,
    tailX: 64,
    tailY: 144,
  }
}

const segmenter = new Intl.Segmenter('ko')
const letters = (text) => Array.from(segmenter.segment(text), (part) => part.segment)

// Prefer word boundaries, splitting only words that cannot fit on an empty line.
export function speechLines(value, maxWidth, measure) {
  const lines = []
  for (const paragraph of value.split(/\r?\n/)) {
    let line = ''
    for (const word of paragraph.trim().split(/\s+/)) {
      if (line && measure(line + ' ' + word) <= maxWidth) {
        line += ' ' + word
        continue
      }
      if (line) lines.push(line)
      line = word
      if (measure(word) <= maxWidth) continue
      line = ''
      for (const letter of letters(word)) {
        if (line && measure(line + letter) > maxWidth) {
          lines.push(line)
          line = ''
        }
        line += letter
      }
    }
    lines.push(line)
  }
  return lines
}

function layout(ctx, item) {
  const { text, type, style, fontSize, padding, fontWeight, stroke } = item
  const sound = type === 'sound'
  const inset = style === 'shout' ? 0.15 : ['thought', 'nervous'].includes(style) ? 0.1 : 0
  const pad = padding + (style === 'plain' ? 0 : stroke) + (sound ? fontSize * 0.14 : 0)
  ctx.font = fontWeight + ' ' + fontSize + 'px "Noto Sans KR Variable", sans-serif'
  const measure = (str) => ctx.measureText(str).width
  const usable = 1 - 2 * inset
  const space = Math.max(fontSize, (item.w || fontSize * 11) * usable - 2 * pad)
  const lines = speechLines(text, space, measure)
  const longest = Math.max(fontSize, ...lines.map(measure))
  const w = Math.ceil(Math.max(item.w || 0, (longest + 2 * pad) / usable))
  const lineHeight = fontSize * (sound ? 1.6 : 1.36)
  const h = Math.ceil((lines.length * lineHeight + 2 * pad) / usable)
  return { lines, lineHeight, w, h, inset, pad }
}

export function fitSpeech(ctx, item) {
  ctx.save()
  const { w, h } = layout(ctx, item)
  ctx.restore()
  return { w, h }
}

function outline(ctx, item) {
  const { w, h, style, stroke } = item
  const half = stroke
  const radius = Math.min(w, h)
  ctx.beginPath()
  if (style === 'shout' || style === 'thought' || style === 'nervous') {
    // A rounded rectangle parametrized by angle, with room for text at the corners.
    const count = style === 'shout' ? 40 : 120
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count
      const dx = Math.cos(angle)
      const dy = Math.sin(angle)
      const radius = (dx ** 4 + dy ** 4) ** -0.25
      const amplitude =
        style === 'shout'
          ? 0.77 + 0.23 * (i % 2)
          : style === 'thought'
            ? 0.93 + 0.07 * Math.sin(14 * angle)
            : 0.93 + 0.04 * Math.sin(21 * angle) + 0.025 * Math.cos(33 * angle)
      const x = w / 2 + (w / 2 - half) * dx * radius * amplitude
      const y = h / 2 + (h / 2 - half) * dy * radius * amplitude
      ctx.lineTo(x, y)
    }
    ctx.closePath()
  } else {
    const corner = style === 'caption' ? 0 : style === 'chat' ? 0.15 : 0.42
    ctx.roundRect(half, half, w - 2 * half, h - 2 * half, Math.max(0, radius - 2 * half) * corner)
  }
}

function body(ctx, item) {
  const { style, stroke, fill, w, h, tailX, tailY, outline: edge } = item
  if (style === 'plain') return
  ctx.lineJoin = ctx.lineCap = 'round'
  // Interior paint hides the inside half of the outline and the tail seam.
  ctx.lineWidth = stroke * 2
  ctx.fillStyle = fill
  ctx.strokeStyle = edge
  if (style === 'whisper') ctx.setLineDash([Math.max(4, stroke * 2), Math.max(4, stroke * 2)])
  outline(ctx, item)
  if (stroke) ctx.stroke()
  const x = w / 2,
    y = h / 2
  const dx = tailX - x,
    dy = tailY - y
  const length = Math.hypot(dx, dy)
  if (style !== 'caption' && (Math.abs(dx) > x || Math.abs(dy) > y)) {
    if (style === 'thought') {
      ctx.lineWidth = stroke
      const start = 1 / Math.max(Math.abs(dx / x), Math.abs(dy / y))
      for (let i = 1; i <= 3; i++) {
        const t = start + ((1 - start) * i) / 3
        ctx.beginPath()
        ctx.arc(x + dx * t, y + dy * t, (4 - i) * Math.min(x, y) * 0.065, 0, 2 * Math.PI)
        ctx.fill()
        if (stroke) ctx.stroke()
      }
    } else {
      // Place the base inside the bubble and repaint its interior over the seam.
      const scale = 0.58 / Math.max(Math.abs(dx / x), Math.abs(dy / y))
      const base = (Math.min(x, y) * 0.29) / length
      ctx.beginPath()
      ctx.moveTo(x + dx * scale + dy * base, y + dy * scale - dx * base)
      ctx.lineTo(tailX, tailY)
      ctx.lineTo(x + dx * scale - dy * base, y + dy * scale + dx * base)
      if (stroke) ctx.stroke()
      ctx.fill()
    }
    outline(ctx, item)
  }
  ctx.fill()
  ctx.setLineDash([])
}

function soundLine(ctx, item, text, x, y) {
  const { style, fontSize, stroke, color, fill, outline, align } = item
  const chars = letters(text)
  const widths = chars.map((char) => ctx.measureText(char).width)
  const width = widths.reduce((a, b) => a + b, 0)
  let left = x - (align === 'left' ? 0 : align === 'right' ? width : width / 2)
  ctx.textAlign = 'center'
  ctx.lineJoin = 'round'
  for (const [i, char] of chars.entries()) {
    const t = chars.length > 1 ? i / (chars.length - 1) : 0.5
    ctx.save()
    ctx.translate(left + widths[i] / 2, y)
    if (style === 'arch') {
      ctx.translate(0, ((t - 0.5) ** 2 - 0.125) * fontSize)
      ctx.rotate((t - 0.5) * 0.62)
    } else if (style === 'shake') {
      ctx.translate(0, (i % 2 ? 1 : -1) * fontSize * 0.1)
      ctx.rotate(i % 2 ? 0.14 : -0.14)
    } else if (style === 'grow') ctx.scale(1, 0.65 + t * 0.65)
    else if (style === 'slant') ctx.transform(1, 0, -0.24, 1, 0, 0)
    if (style === 'shadow') {
      ctx.fillStyle = outline
      ctx.fillText(char, fontSize * 0.1, fontSize * 0.12)
    }
    if (stroke) {
      if (style === 'impact') {
        ctx.lineWidth = stroke * 2
        ctx.strokeStyle = fill
        ctx.strokeText(char, 0, 0)
      }
      ctx.lineWidth = stroke
      ctx.strokeStyle = outline
      ctx.strokeText(char, 0, 0)
    }
    ctx.fillStyle = color
    ctx.fillText(char, 0, 0)
    ctx.restore()
    left += widths[i]
  }
}

export function drawSpeech(ctx, item) {
  const { w, h, type, align } = item
  if (!(w > 0 && h > 0)) return
  ctx.save()
  const box = layout(ctx, item)
  if (type === 'bubble') body(ctx, item)
  ctx.translate(w / 2, h / 2)
  const scale = Math.min(1, w / box.w, h / box.h)
  ctx.scale(scale, scale)
  const edge = ((w / 2) * (1 - 2 * box.inset)) / scale - box.pad
  const x = align === 'left' ? -edge : align === 'right' ? edge : 0
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillStyle = item.color
  box.lines.forEach((line, index) => {
    const y = (index - (box.lines.length - 1) / 2) * box.lineHeight
    if (type === 'sound') soundLine(ctx, item, line, x, y)
    else ctx.fillText(line, x, y)
  })
  ctx.restore()
}

export function speechControls(item, change) {
  const sound = item.type === 'sound'
  const section = document.createElement('div')
  section.className = 'speech-fields'
  const fields = new Map()
  function field(title, key, input, wide = false) {
    const label = document.createElement('label')
    if (wide) label.className = 'speech-wide'
    label.append(title, input)
    input.value = input.type === 'number' ? Math.round(item[key] * 100) / 100 : item[key]
    if (key !== 'text') fields.set(key, input)
    input.addEventListener('input', () => {
      if (input.type === 'number') {
        if (!input.validity.valid || !input.value) return
        change({ [key]: input.valueAsNumber })
      } else change({ [key]: key === 'fontWeight' ? Number(input.value) : input.value })
    })
    section.append(label)
  }
  function select(title, key, options, wide = false) {
    const menu = document.createElement('select')
    for (const [value, label] of Object.entries(options)) menu.add(new Option(label, value))
    field(title, key, menu, wide)
  }
  function number(title, key, min, max) {
    const input = document.createElement('input')
    Object.assign(input, { type: 'number', required: true, min, max, step: 'any' })
    input.addEventListener('blur', () => {
      if (!input.validity.valid) input.value = item[key]
    })
    field(title, key, input)
  }
  const text = document.createElement('textarea')
  Object.assign(text, { className: 'speech-text', rows: 3, maxLength: 1000 })
  field(sound ? '효과음' : '대사', 'text', text, true)
  select(sound ? '글자 효과' : '말풍선 모양', 'style', sound ? sounds : bubbles, true)
  number('글자 크기', 'fontSize', 4, 500)
  select('글자 굵기', 'fontWeight', { 400: '보통', 600: '약간 굵게', 700: '굵게', 900: '아주 굵게' })
  select('정렬', 'align', { left: '왼쪽', center: '가운데', right: '오른쪽' })
  number('안쪽 여백', 'padding', 0, 200)
  number('선 굵기', 'stroke', 0, 50)
  for (const [key, title] of [
    ['color', '글자색'],
    ['outline', '선 색'],
    ['fill', sound ? '바깥 선' : '배경색'],
  ]) {
    const input = document.createElement('input')
    input.type = 'color'
    field(title, key, input)
  }
  const storeKey = 'hydraw-comic-style-' + item.type
  const save = document.createElement('button')
  const apply = document.createElement('button')
  save.type = apply.type = 'button'
  save.className = apply.className = 'soft'
  save.textContent = '스타일 저장'
  save.title = '이 브라우저에 현재 스타일 하나를 저장합니다.'
  apply.textContent = '스타일 적용'
  let stored
  try {
    stored = JSON.parse(localStorage.getItem(storeKey))
  } catch {}
  apply.disabled = !stored
  save.onclick = () => {
    stored = Object.fromEntries([...fields.keys()].map((key) => [key, item[key]]))
    apply.disabled = false
    try {
      localStorage.setItem(storeKey, JSON.stringify(stored))
      save.textContent = '저장했어요'
    } catch {
      save.textContent = '저장 실패'
    }
    setTimeout(() => {
      save.textContent = '스타일 저장'
    }, 1600)
  }
  apply.onclick = () => {
    const patch = {}
    for (const [key, input] of fields) {
      const before = input.value
      input.value = stored[key]
      if (input.value && input.validity.valid)
        patch[key] = typeof item[key] === 'number' ? Number(input.value) : input.value
      else input.value = before
    }
    change(patch)
  }
  section.append(save, apply)
  return section
}
