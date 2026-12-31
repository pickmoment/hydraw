import { artDefaults } from './art.js'
import { fitSpeech, speechDefaults } from './speech.js'
import { storyboard } from './story.js'
import { designPage, saveTemplate } from './page-design.js'
import { editDrawing } from './drawing.js'
import { clamp, layout, clonePanel, move, newPage, resizeItem, swapContent, uid, tail } from './model.js'
import { insertTools, popup, scriptDialog } from './ui.js'
import {
  chooseSource,
  insertDrawing,
  openShelf,
  placePanel,
  storeEntry,
  transparentPng,
} from './library.js'
import { openPublisher } from './publish.js'

function addObject(type, s, api) {
  const p = s.panel
  const unit = Math.min(p.w, p.h)
  let item
  if (type === 'actor') {
    const h = Math.min(p.h * 0.64, p.w * 0.88)
    const w = (h * 240) / 280
    item = { ...artDefaults(type), w, h, x: (p.w - w) / 2, y: p.h * 0.94 - h }
  } else if (type === 'effect') {
    item = { ...artDefaults(type), x: 0, y: 0, w: p.w, h: p.h }
  } else {
    item = speechDefaults(type)
    resizeItem(item, (unit * 0.055) / 36)
    item.w = p.w * 0.48
    Object.assign(item, fitSpeech(api.ctx, item))
    item.x = (p.w - item.w) / 2
    item.y = p.h * 0.09
    item.tailX = item.w * 0.35
    item.tailY = item.h + unit * 0.11
    if (type === 'bubble' && ['actor', 'drawing', 'image'].includes(s.item?.type))
      item.target = s.item.id
  }
  item.id = uid()
  if (type === 'effect') p.items.unshift(item)
  else p.items.push(item)
  api.select(item, true)
  api.commit()
  if (item.text != null) api.editText()
}

function compose(s, api) {
  const el = scriptDialog()
  const input = el.querySelector('textarea')
  if (s.script != null) input.value = s.script
  input.oninput = () => (s.script = input.value)
  el.querySelector('[data-cmd=compose]').onclick = () => {
    const pages = storyboard(
      s.book,
      input.value,
      api.ctx,
      +el.querySelector('select').value,
      el.querySelector('[name=samples]').checked,
    )
    if (!pages.length) {
      input.focus()
      return
    }
    const empty =
      s.book.pages.length === 1 &&
      s.page.panels.length === 1 &&
      !s.panel.items.length &&
      !s.panel.background
    const start = empty ? 0 : s.index + 1
    s.book.pages.splice(start, empty ? 1 : 0, ...pages)
    el.close()
    api.navigate(start)
    api.commit()
  }
}

export function command(key, s, api, session, state) {
  const [cmd, value] = key.split(':')
  const { book, index, page, panel, item, pi } = s
  const pages = book.pages
  const delta = ['prev', 'prevOrder', 'priorFrame'].includes(cmd) ? -1 : 1
  switch (cmd) {
    case 'tool': {
      // Continue the selected drawing, or the only drawing on an otherwise unselected panel.
      const drawings = panel.items.filter((i) => i.type === 'drawing' && i.role === 'art')
      const target =
        item?.type === 'drawing' ? item : !item && drawings.length === 1 ? drawings[0] : null
      return editDrawing(s, api, target?.role ?? 'art', value, target)
    }
    case 'insert': {
      const menu = popup(`${pi + 1}컷에 추가`, insertTools())
      menu.querySelector('.toon-additions').onclick = (event) => {
        const button = event.target.closest('button')
        if (!button) return
        menu.close()
        command(button.dataset.cmd, s, api, session, state)
      }
      return
    }
    case 'preview':
    case 'export':
      return openPublisher({
        book,
        index,
        mode: cmd,
        renderPage: api.renderPage,
        renderProgress: api.renderProgress,
      })
    case 'studio':
      return chooseSource(s, api, session, state, 'art')
    case 'editDrawing':
      if (item?.type === 'drawing') return editDrawing(s, api, item.role, 'edit', item)
      return
    case 'quick':
      return command('pen', s, api, session, state)
    case 'actor':
      return chooseSource(s, api, session, state, 'actor', () => addObject('actor', s, api))
    case 'effect':
    case 'bubble':
    case 'sound':
      return addObject(cmd, s, api)
    case 'image':
      return insertDrawing(s, api, session, state)
    case 'storeActor':
    case 'storeScene':
      return storeEntry(s, api, cmd === 'storeActor' ? 'actor' : 'scene')
    case 'storeItem':
      return storeEntry(
        s,
        api,
        item.role === 'background'
          ? 'background'
          : ['effect', 'bubble'].includes(item.type)
            ? item.type
            : 'prop',
      )
    case 'template':
      return saveTemplate(s, api)
    case 'shelf':
      return openShelf(s, api)
    case 'png':
      return transparentPng(s, api)
    case 'script':
      return compose(s, api)
    case 'pen':
    case 'erase':
    case 'frames':
    case 'select':
    case 'pan':
      api.select(null, !['pan', 'select'].includes(cmd), cmd)
      api.refreshSelection()
      return
    case 'outline':
      api.select(null, false, 'outline')
      api.refreshSelection()
      return
    case 'rectangle':
      panel.shape = null
      break
    case 'background':
      return chooseSource(s, api, session, state, 'background', () =>
        command('sampleBackground', s, api, session, state),
      )
    case 'sampleBackground':
      panel.background ??= artDefaults('background')
      api.select(null, true, 'background')
      break
    case 'noBg':
      delete panel.background
      api.select(null)
      break
    case 'allBg':
      api.invalidate()
      for (const p of pages) for (const f of p.panels) f.background = { ...panel.background }
      break
    case 'layer':
      api.select(panel.items[value], true)
      api.refreshSelection()
      return
    case 'allFont':
      api.invalidate()
      for (const p of pages)
        for (const f of p.panels)
          for (const i of f.items) {
            if (i.type !== 'bubble') continue
            for (const k of ['fontSize', 'fontWeight', 'color', 'align']) i[k] = item[k]
            Object.assign(i, fitSpeech(api.ctx, i))
          }
      break
    case 'layout':
      layout(book, page, +value)
      s.pi = 0
      api.select(null, s.tool === 'frames', s.tool)
      break
    case 'copyFrame':
      s.clip = clonePanel(panel)
      api.note('컷을 복사했어요. 다른 컷을 선택해 붙여넣으세요.')
      api.refreshSelection()
      return
    case 'pasteFrame':
      if (!s.clip) return
      placePanel(panel, s.clip, true)
      break
    case 'priorFrame':
    case 'laterFrame':
      swapContent(page, pi, pi + delta)
      s.pi = clamp(pi + delta, 0, page.panels.length - 1)
      break
    case 'cover':
    case 'ending':
      return designPage(s, api, cmd)
    case 'add':
    case 'duplicate':
      pages.splice(
        index + 1,
        0,
        cmd === 'add' ? newPage(book) : { ...page, panels: page.panels.map(clonePanel) },
      )
      api.navigate(index + 1)
      break
    case 'delete':
      if (pages.length === 1) return
      pages.splice(index, 1)
      api.navigate(Math.min(index, pages.length - 1))
      break
    case 'prevOrder':
    case 'nextOrder':
      move(pages, index, index + delta)
      api.navigate(clamp(index + delta, 0, pages.length - 1))
      break
    case 'prev':
    case 'next':
    case 'page':
      api.browse(cmd === 'page' ? +value : clamp(index + delta, 0, pages.length - 1))
      return
    case 'remove':
    case 'up':
    case 'down':
    case 'copy': {
      if (!item) return
      const i = panel.items.indexOf(item)
      if (cmd === 'remove') {
        for (const it of panel.items)
          if (it.target === item.id) Object.assign(it, tail(it, panel), { target: undefined })
        panel.items.splice(i, 1)
        api.select(null)
      } else if (cmd === 'copy') {
        const copy = { ...structuredClone(item), id: uid(), x: item.x + 20, y: item.y + 20 }
        panel.items.push(copy)
        api.select(copy)
      } else move(panel.items, i, cmd === 'up' ? panel.items.length - 1 : 0)
      break
    }
    default:
      return
  }
  api.commit()
}
