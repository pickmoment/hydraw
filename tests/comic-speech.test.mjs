import assert from 'node:assert/strict'
import test from 'node:test'
import {
  fitSpeech,
  parseScript,
  sampleScript,
  speechDefaults,
  speechLines,
} from '../src/comic/speech.js'

test('script keeps speaker directions, timestamps, multiple effects and panel boundaries', () => {
  const scenes = parseScript(`# 1컷
표정: 웃음
모모: 안녕!
자세: 달리기
토리：지금 9:30이야!
표정: 놀람
모모: 정말?
효과: 땀, 집중선
효과음: 두근

[2컷]
내레이션: 다음 날
인물: 토리
대사: 좋은 아침
컷 3
# 4컷`)
  assert.equal(scenes.length, 2)
  assert.deepEqual(scenes[0].actors, [
    { name: '모모', pose: '달리기', expression: '웃음' },
    { name: '토리', pose: '', expression: '놀람' },
  ])
  assert.equal(scenes[0].dialogues[1].text, '지금 9:30이야!')
  assert.deepEqual(scenes[0].effects, ['땀', '집중선'])
  assert.deepEqual(scenes[0].sounds, ['두근'])
  assert.deepEqual(scenes[1].dialogues, [
    { name: '', text: '다음 날' },
    { name: '토리', text: '좋은 아침' },
  ])
  assert.deepEqual(parseScript('   \n# 1컷\n'), [])
  assert.equal(parseScript(sampleScript).length, 4)
})

test('Korean wrapping keeps words, manual breaks and grapheme clusters together', () => {
  const width = (s) => Array.from(s).length
  assert.deepEqual(speechLines('오늘도 좋은 아침', 5, width), ['오늘도', '좋은 아침'])
  assert.deepEqual(speechLines('두근두근\n\n쿵!', 2, width), ['두근', '두근', '', '쿵!'])
  assert.deepEqual(speechLines('👨‍👩‍👦야', 1, width), ['👨‍👩‍👦', '야'])
})

test('automatic bubble fit respects preferred width and grows with dialogue and padding', () => {
  const ctx = { save() {}, restore() {}, measureText: (s) => ({ width: s.length * 20 }) }
  const item = { ...speechDefaults('bubble', '안녕'), w: 180 }
  const single = fitSpeech(ctx, item)
  const many = fitSpeech(ctx, { ...item, text: '반갑습니다 안녕하세요' })
  assert.equal(single.w, 180)
  assert.equal(many.w, 180)
  assert.ok(many.h > single.h)
  assert.ok(fitSpeech(ctx, { ...item, padding: 40 }).h > single.h)
  assert.ok(fitSpeech(ctx, { ...item, style: 'shout' }).h > single.h)
  assert.ok(fitSpeech(ctx, speechDefaults('sound')).w > 0)
})
