import { clonePanel, newPage, reflow, resizeItem, uid } from './model.js'
import { speechDefaults, fitSpeech } from './speech.js'

export function pageTemplate(book, page, kind, name) {
  return { kind, name, width: book.width, page: structuredClone(page) }
}

export function useTemplate(book, entry, fields, ctx) {
  const page = { ...structuredClone(entry.page), panels: entry.page.panels.map(clonePanel) }
  const scale = book.width / entry.width
  page.height =
    book.mode === 'pages' ? book.height : Math.max(320, Math.min(4096, Math.round(page.height * scale)))
  for (const key of ['margin', 'gutter', 'border', 'radius', 'gap']) page[key] *= scale
  reflow(book, page)
  for (const panel of page.panels)
    for (const item of panel.items) {
      if (item.slot && Object.hasOwn(fields, item.slot)) {
        item.text = fields[item.slot]
        const size = fitSpeech(ctx, item)
        const fit = Math.min(1, item.h / size.h, item.w / size.w)
        if (fit < 1) item.fontSize *= fit
      }
    }
  return page
}

export function makeCover(book, kind, ctx, { fields = {}, source, character, art, placement } = {}) {
  const page = newPage(book)
  page.border = 0
  const full = art && placement === 'fill'
  if (full) {
    page.margin = 0
    reflow(book, page)
  }
  const panel = page.panels[0],
    { w, h } = panel
  const unit = Math.min(w, h)
  const headline = fields.headline ?? (kind === 'cover' ? book.title : '')
  const subline = fields.subline ?? ''
  const credit = fields.credit ?? ''
  function line(text, slot, cy, size) {
    if (!text.trim()) return
    const item = {
      ...speechDefaults('bubble', text),
      id: uid(),
      style: 'plain',
      slot,
      fontWeight: slot === 'headline' ? 900 : 600,
      fontSize: Math.round(unit * size),
      padding: 0,
      stroke: 0,
      fixedWidth: true,
      w: w * 0.94,
    }
    const max = slot === 'headline' ? h * 0.19 : h * 0.085
    Object.assign(item, fitSpeech(ctx, item))
    while (item.h > max && item.fontSize > 4) {
      item.fontSize = Math.max(4, item.fontSize * 0.86)
      Object.assign(item, fitSpeech(ctx, item))
    }
    item.x = (w - item.w) / 2
    item.y = cy * h - item.h / 2
    panel.items.push(item)
  }
  const top = subline ? h * 0.31 : headline ? h * 0.23 : 0,
    bottom = credit ? h * 0.88 : h
  if (art) {
    const { doc, id } = art
    const scale = full
      ? Math.max(w / doc.width, h / doc.height)
      : Math.min(w / doc.width, (bottom - top) / doc.height)
    panel.items.push({
      type: 'drawing',
      id: uid(),
      asset: id,
      name: doc.name,
      role: 'background',
      transparent: false,
      x: (w - doc.width * scale) / 2,
      y: ((full ? h : top + bottom) - doc.height * scale) / 2,
      w: doc.width * scale,
      h: doc.height * scale,
    })
  }
  if (source) {
    const copy = clonePanel(source)
    const f = Math.min(w / copy.w, (bottom - top) / copy.h)
    panel.background = copy.background
    for (const item of copy.items) {
      item.x = (item.x - copy.w / 2) * f + w / 2
      item.y = (item.y - copy.h / 2) * f + (top + bottom) / 2
      resizeItem(item, f)
      panel.items.push(item)
    }
  }
  if (character) {
    const item = structuredClone(character)
    item.id = uid()
    const scale = Math.min((w * 0.8) / item.w, ((bottom - top) * 0.92) / item.h)
    resizeItem(item, scale)
    item.x = (w - item.w) / 2
    item.y = (bottom + top - item.h) / 2
    panel.items.push(item)
  }
  line(headline, 'headline', 0.115, 0.091)
  line(subline, 'subline', 0.25, 0.039)
  line(credit, 'credit', 0.936, 0.035)
  return page
}
