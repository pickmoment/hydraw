import { matchArt, resolveArt } from './art.js'
import { clamp, clonePanel, newPage, resizeItem, uid } from './model.js'
import { fitSpeech, parseScript, speechDefaults } from './speech.js'

function applyBackground(book, panel, name, samples) {
  if (!name) return
  const saved = book.shelf.find((s) => ['scene', 'background'].includes(s.kind) && s.name === name)
  if (!saved) {
    if (samples) panel.background = resolveArt('background', name)
    else panel.notes.push('배경 · ' + name)
    return
  }
  const scene = clonePanel(saved.panel)
  panel.background = scene.background
  const k = Math.min(panel.w / scene.w, panel.h / scene.h)
  for (const item of scene.items) {
    item.x = (item.x - scene.w / 2) * k + panel.w / 2
    item.y = (item.y - scene.h / 2) * k + panel.h / 2
    resizeItem(item, k)
    panel.items.push(item)
  }
}

function cast(book, { name, expression, pose }, samples) {
  const saved = book.shelf.find((s) => s.kind === 'actor' && s.name === name)
  const source = saved?.panel.items.find((i) => ['actor', 'image', 'drawing'].includes(i.type))
  if (!source && !samples) return null
  const item = source ? structuredClone(source) : resolveArt('actor', name)
  if (item.type === 'actor') Object.assign(item, matchArt('actor', expression + ' ' + pose))
  if (item.type === 'drawing') {
    item.variants = { ...item.variants }
    if (expression) item.variants.표정 = expression
    if (pose) item.variants.자세 = pose
  }
  return { ...item, id: uid(), name }
}

function lettering(panel, scene, actors, ctx) {
  const { w, h } = panel
  const unit = Math.min(w, h)
  const gap = unit * 0.035
  const lines = [
    ...scene.dialogues.map((line) => ({ ...line, type: 'bubble' })),
    ...scene.sounds.map((text) => ({ type: 'sound', text })),
  ]
  if (!lines.length) return gap
  // Short exchanges fit side by side. Longer passages get the full row.
  const paired = lines.length === 2 && lines.every((line) => line.text.length <= 14)
  const width = paired ? (w - gap * 3) / 2 : w * 0.86
  const labels = lines.map(({ type, text, name }) => {
    const item = { ...speechDefaults(type, text), id: uid() }
    const actor = name && actors.find((a) => a.name === name)
    if (actor) item.target = actor.id
    else if (type === 'bubble' && !name) item.style = 'caption'
    if (actor?.expression === '충격') item.style = 'shout'
    const font = unit * (type === 'sound' ? 0.076 : 0.054)
    resizeItem(item, font / item.fontSize)
    const natural = fitSpeech(ctx, item)
    item.w = Math.min(width, natural.w + font)
    Object.assign(item, fitSpeech(ctx, item))
    return item
  })
  const occupied = paired
    ? Math.max(...labels.map((i) => i.h))
    : labels.reduce((sum, item) => sum + item.h + gap, -gap)
  const scale = Math.min(1, (h * (actors.length ? 0.38 : 0.82)) / occupied)
  const top = scene.actors.length ? h * 0.08 : (h - occupied * scale) / 2
  let y = top
  labels.forEach((item, index) => {
    resizeItem(item, scale)
    const actorIndex = actors.findIndex((a) => a.id === item.target)
    const center = (actorIndex + 0.5) / actors.length
    const focus = paired ? 0.25 + index * 0.5 : actorIndex < 0 || actors.length === 1 ? 0.5 : center
    item.x = clamp(w * focus - item.w / 2, gap, w - gap - item.w)
    item.y = paired ? top + (occupied * scale - item.h) / 2 : y
    item.tailX = item.w * 0.5
    item.tailY = item.h + 2 * gap
    if (!paired) y += item.h + gap * scale
    panel.items.push(item)
  })
  return top + occupied * scale + gap
}

function compose(book, panel, scene, ctx, samples) {
  panel.notes = []
  applyBackground(book, panel, scene.background, samples)
  const actors = scene.actors
    .map((actor) => {
      const item = cast(book, actor, samples)
      if (!item) panel.notes.push([actor.name, actor.expression, actor.pose].filter(Boolean).join(' · '))
      return item
    })
    .filter(Boolean)
  const { w, h } = panel
  const accents = []
  for (const label of scene.effects) {
    const effect = { ...resolveArt('effect', label), id: uid() }
    if (['집중선', '속도선', '충격파', '망점', '사선', '그물무늬', '먹구름선'].includes(effect.effect)) {
      panel.items.push({ ...effect, x: 0, y: 0, w, h })
    } else accents.push(effect)
  }
  // Place speakers under their dialogue, using the measured lettering as a ceiling.
  const top = lettering(panel, scene, actors, ctx)
  const cell = (w * 0.94) / Math.max(1, actors.length)
  actors.forEach((actor, index) => {
    const aspect = ['image', 'drawing'].includes(actor.type) ? actor.w / actor.h : 240 / 280
    actor.h = Math.min(h * 0.72, h * 0.95 - top, cell / aspect)
    actor.w = actor.h * aspect
    actor.x = w * 0.03 + (index + 0.5) * cell - actor.w / 2
    actor.y = top + (h - top - actor.h) * 0.72
    panel.items.push(actor)
  })
  accents.forEach((effect, i) => {
    const actor = actors.at(-1)
    const size = actor ? Math.min(actor.w * 0.33, actor.h * 0.25) : Math.min(w, h) * 0.28
    const x = actor ? actor.x + actor.w - size * 0.64 : w * 0.6
    const y = actor ? actor.y + actor.h * 0.05 : h * 0.15
    panel.items.push({
      ...effect,
      x: Math.min(w - size, x),
      y: Math.min(h - size, y + i * size),
      w: size,
      h: size,
    })
  })
}

export function storyboard(book, text, ctx, perPage = 1, samples = true) {
  const scenes = parseScript(text)
  const pages = []
  const count = perPage === 4 ? 4 : 1
  for (let i = 0; i < scenes.length; i += count) {
    const page = newPage(book, Math.min(count, scenes.length - i))
    page.panels.forEach((panel, j) => compose(book, panel, scenes[i + j], ctx, samples))
    pages.push(page)
  }
  return pages
}
