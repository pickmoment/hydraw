export const sampleScript = `# 1컷
배경: 침실
모모: 아… 5분만 더.
표정: 졸림
자세: 앉기

# 2컷
배경: 침실
효과음: 띠리링!
모모: 지금 몇 시지?

# 3컷
모모: 9시 30분?!
표정: 놀람
효과: 집중선

# 4컷
배경: 회사
모모: 안녕하세요…
표정: 당황
자세: 서기
효과: 땀`

function panel() {
  return { background: '', actors: [], dialogues: [], effects: [], sounds: [] }
}

// The most recently named speaker owns subsequent expression and pose directives.
// A direction before the first speaker belongs to that speaker.
export function parseScript(text) {
  const panels = []
  let current, speaker
  function actor(name) {
    speaker = current.actors.find((entry) => entry.name === name || !entry.name)
    if (!speaker) {
      speaker = { name, expression: '', pose: '' }
      current.actors.push(speaker)
    }
    speaker.name = name
    return speaker
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    if (/^(?:#+\s*\d+|(?:#+\s*)?\[?\s*(?:\d+\s*컷|컷\s*\d+)\s*\]?)(?:\s|[.:：-]|$)/.test(line)) {
      current = speaker = null
      continue
    }
    const pair = line.match(/^([^:：]+)[:：]\s*(.*)$/)
    const key = pair ? pair[1].trim() : ''
    const value = pair ? pair[2] : line
    if (!value) continue
    if (!current) {
      current = panel()
      panels.push(current)
    }
    switch (key) {
      case '배경':
        current.background = value
        break
      case '효과음':
        current.sounds.push(value)
        break
      case '효과':
        current.effects.push(
          ...value
            .split(/[,，]/)
            .map((s) => s.trim())
            .filter(Boolean),
        )
        break
      case '인물':
      case '등장인물':
        value
          .split(/[,，]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach(actor)
        break
      case '표정':
      case '자세':
        ;(speaker || actor(''))[key === '표정' ? 'expression' : 'pose'] = value
        break
      case '대사':
        current.dialogues.push({ name: speaker?.name || '', text: value })
        break
      case '':
      case '내레이션':
      case '나레이션':
      case '설명':
      case '자막':
        current.dialogues.push({ name: '', text: value })
        break
      default:
        actor(key)
        current.dialogues.push({ name: key, text: value })
    }
  }
  return panels
}
