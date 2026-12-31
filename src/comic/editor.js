import { designPage } from './page-design.js'
import { editorUI } from './ui.js'
import { drawPage } from './render.js'
import { clamp, move } from './model.js'
import { compact, download } from './store.js'
import { bindCanvas } from './gestures.js'
import { inspectView } from './inspector.js'
import { command } from './commands.js'
import { createReel } from './reel.js'
import { bookSnapshots } from './snapshots.js'
import './reel.css'

export function editBook(book, images, db, session, state, onHome, editDrawing, switchMode, fresh) {
  const el = document.createElement('dialog')
  el.className = 'toon-editor'
  el.setAttribute('aria-label', '만화 편집기')
  el.innerHTML = editorUI(book, state.keys)
  document.body.append(el)
  el.showModal()
  const find = (q) => el.querySelector(q)
  const side = find('.toon-side'),
    strip = find('.toon-strip'),
    stage = find('.toon-stage'),
    sheet = find('.toon-sheet')
  const canvas = find('.toon-canvas'),
    title = find('.toon-title'),
    status = find('[role=status]')
  const menu = find('.toon-menu')
  const trigger = find('.toon-head .title')
  function updateTitle() {
    const name = book.title || '제목 없음'
    trigger.querySelector('span').textContent = name
    trigger.setAttribute('aria-label', '만화 메뉴 · ' + name)
  }
  function toggleMenu(open) {
    menu.hidden = !open
    trigger.setAttribute('aria-expanded', String(open))
    if (open) {
      showPanel(null)
      menu.style.setProperty('--menu-left', trigger.getBoundingClientRect().left + 'px')
      menu.querySelector('[data-cmd=home]').focus()
    } else trigger.focus({ preventScroll: true })
  }
  const button = (cmd) =>
    find('.toon-work [data-cmd="' + cmd + '"]') ?? find('.toon-head [data-cmd="' + cmd + '"]')
  const s = {
    book,
    index: 0,
    pi: 0,
    tool: 'select',
    id: null,
    onion: false,
    zoom: 1,
    pen: { weight: 6, color: '#252337' },
    get page() {
      return book.pages[this.index]
    },
    get panel() {
      return this.page.panels[this.pi]
    },
    get item() {
      if (this.id) return this.panel.items.find((i) => i.id === this.id)
    },
  }
  const snapshots = bookSnapshots(book)
  let stripDirty = true
  const api = {
    pageTemplate: (entry) => designPage(s, api, entry.kind, entry),
    editDrawing: () => act('editDrawing'),
    invalidate() {
      snapshots.invalidate()
      stripDirty = true
      reel?.update()
    },
    images,
    session,
    state,
    db,
    async studio(doc, start) {
      el.close()
      try {
        return await editDrawing(doc, start)
      } finally {
        el.showModal()
        refresh()
      }
    },
    ctx: document.createElement('canvas').getContext('2d'),
    note,
    commit,
    select,
    navigate,
    browse(index, inline = false) {
      navigate(index, { inline, browsing: true })
      // Browsing is not a separate edit. Undo the next change on the page
      // the artist actually entered, even if they arrived by scrolling.
      Object.assign(history[cursor], { index, pi: 0, id: null })
      refresh()
    },
    paint,
    refreshSelection() {
      inspect()
      gestures.overlay()
    },
    inspect,
    renderPage: (i, scale = 1) => drawPage(document.createElement('canvas'), book, i, images, scale),
    reference(item) {
      const panel = { ...s.panel, x: 0, y: 0, items: s.panel.items.filter((i) => i !== item) }
      if (!panel.background && !panel.items.length) return
      const page = { ...s.page, height: panel.h, panels: [panel], border: 0 }
      return drawPage(document.createElement('canvas'), { width: panel.w, pages: [page] }, 0, images)
    },
    renderProgress: (i, count, scale = 1) =>
      drawPage(document.createElement('canvas'), book, i, images, scale, count),
    editText() {
      showPanel('options')
      inspect()
      const input = find('.speech-text')
      input?.focus()
      input?.select()
    },
  }
  const gestures = bindCanvas(find('.toon-overlay'), s, api)
  const reel = book.mode === 'scroll' ? createReel(stage, sheet, s, api) : null
  const thumbs = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        const c = target.querySelector('canvas')
        if (!c || !target.isConnected) continue
        if (isIntersecting) {
          target.dataset.visible = 'true'
          thumbnail(+target.dataset.page)
        } else {
          delete target.dataset.visible
          c.width = 1
          c.height = 1
        }
      }
    },
    { root: strip, rootMargin: '200px 0px' },
  )
  let noteTimer,
    saveTimer,
    revision = 0,
    saved = fresh ? 0 : -1,
    closed = false
  function note(message) {
    const label = find('.toon-note')
    label.textContent = message
    label.hidden = false
    clearTimeout(noteTimer)
    noteTimer = setTimeout(() => (label.hidden = true), 3000)
  }
  function save() {
    clearTimeout(saveTimer)
    const rev = revision
    if (!db) {
      status.textContent = '파일 저장 필요'
      return Promise.resolve(false)
    }
    return db
      .save(book)
      .then(() => {
        saved = rev
        if (revision === rev) status.textContent = '저장됨'
        return true
      })
      .catch(() => {
        status.textContent = '저장 실패'
        note('자동 저장에 실패했어요. 파일 저장으로 작품을 보관하세요.')
        return false
      })
  }
  function schedule() {
    revision++
    status.textContent = '저장 중…'
    clearTimeout(saveTimer)
    saveTimer = setTimeout(save, 300)
  }
  function exportFile() {
    download(
      new Blob([JSON.stringify(compact(book))], { type: 'application/json' }),
      (book.title || '만화') + '.hydraw-comic',
    )
  }
  function pagehide() {
    if (saved !== revision) save()
  }
  function destroy() {
    resize.disconnect()
    thumbs.disconnect()
    reel?.close()
    window.removeEventListener('pagehide', pagehide)
    clearTimeout(noteTimer)
    clearTimeout(saveTimer)
    el.close()
    el.remove()
  }
  async function leave(mode) {
    if (closed) return
    closed = true
    if (saved !== revision && !(await save())) {
      if (!confirm('자동 저장을 사용할 수 없어요. 만화 파일을 내려받고 계속할까요?')) {
        closed = false
        return
      }
      exportFile()
    }
    if (mode === 'drawing' || mode === 'animation') {
      el.close()
      el.remove()
      return switchMode(mode)
    }
    try {
      await onHome(mode)
    } catch {
      note('만화 목록을 열 수 없어요.')
    } finally {
      closed = false
    }
  }
  const history = []
  let cursor = -1,
    lastField,
    lastChange = 0
  function record(changed) {
    const active = document.activeElement
    const field = active?.matches('input,textarea') ? active : null
    const now = Date.now()
    if (!field || lastField !== field || now - lastChange > 900 || cursor !== history.length - 1)
      cursor++
    history.splice(cursor, Infinity, {
      data: snapshots.capture(changed),
      index: s.index,
      pi: s.pi,
      id: s.id,
    })
    if (history.length > 45) {
      history.shift()
      cursor--
    }
    lastField = field
    lastChange = now
  }
  function step(dir) {
    const entry = history[cursor + dir]
    if (!entry) return
    cursor += dir
    lastField = null
    snapshots.restore(entry.data)
    title.value = book.title
    updateTitle()
    navigate(entry.index)
    s.pi = entry.pi
    s.id = entry.id
    schedule()
    refresh()
  }
  function commit(full = true) {
    record(s.page)
    schedule()
    if (full) refresh()
    else {
      paint()
      thumbnail(s.index)
      buttons()
    }
  }
  function navigate(index, { inline = false, browsing = false } = {}) {
    s.index = index
    s.pi = 0
    if (!reel) s.zoom = 1
    if (!browsing) stripDirty = true
    reel?.update({ reveal: !inline, rebuild: !browsing })
    select(null)
  }
  function showPanel(name) {
    for (const key of ['pages', 'options']) {
      const trigger = find('.toon-footer [data-cmd=' + key + ']')
      const open = key === name && !!trigger.offsetWidth
      el.classList.toggle('show-' + key, open)
      trigger.setAttribute('aria-expanded', String(open))
    }
    if (name === 'pages') strip.children[s.index]?.focus()
  }
  function select(item, options = false, tool = 'select') {
    s.id = item?.id
    s.tool = tool
    side.scrollTop = 0
    showPanel(options ? 'options' : null)
  }
  let onion
  function paint() {
    if (!el.open) return
    const { page, index } = s
    const fit = Math.max(
      0.01,
      Math.min(
        (stage.clientWidth - 32) / book.width,
        (stage.clientHeight - 32) / (reel ? book.height : page.height),
      ),
    )
    const size = fit * s.zoom
    sheet.style.width = book.width * size + 'px'
    sheet.style.height = page.height * size + 'px'
    reel?.sync(size)
    const scale = Math.min(size * devicePixelRatio, 4096 / Math.max(book.width, page.height))
    drawPage(canvas, book, index, images, scale)
    if (s.onion && index) {
      const ctx = canvas.getContext('2d')
      const previous = history[cursor].data.pages[index - 1]
      if (onion?.page !== previous || onion.scale !== scale || onion.index !== index)
        onion = { page: previous, index, scale, canvas: api.renderPage(index - 1, scale) }
      ctx.save()
      ctx.resetTransform()
      ctx.globalAlpha = 0.24
      ctx.drawImage(onion.canvas, 0, 0, canvas.width, canvas.height)
      ctx.restore()
    } else onion = null
    gestures.overlay()
  }
  function thumbnail(i) {
    const row = strip.children[i]
    if (!row?.dataset.visible) return
    const c = row.querySelector('canvas')
    if (c) drawPage(c, book, i, images, Math.min(170 / book.width, 210 / book.pages[i].height))
  }
  function buttons() {
    for (const [cmd, disabled] of Object.entries({
      undo: cursor <= 0,
      redo: cursor >= history.length - 1,
      prev: s.index === 0,
      next: s.index === book.pages.length - 1,
      prevOrder: !s.index,
      nextOrder: s.index === book.pages.length - 1,
      delete: book.pages.length === 1,
    }))
      button(cmd).disabled = disabled
    const active = ['outline', 'frames'].includes(s.tool)
      ? 'frames'
      : ['pen', 'erase'].includes(s.tool)
        ? 'insert'
        : s.tool === 'pan'
          ? 'pan'
          : 'select'
    for (const cmd of ['select', 'frames', 'insert', 'pan']) {
      const btn = button(cmd)
      btn.classList.toggle('active', cmd === active)
      btn.setAttribute('aria-pressed', String(cmd === active))
    }
  }
  function inspect() {
    if (s.tool === 'background' && !s.panel.background) s.tool = 'select'
    inspectView(side, s, api)
    buttons()
    // Replacing an inspector control can leave shortcuts routed outside the dialog.
    if (el.open && document.activeElement === document.body)
      find('.toon-overlay').focus({ preventScroll: true })
  }
  function refresh() {
    inspect()
    paint()
    const old = strip.querySelector('.active')
    const rebuild = strip.children.length !== book.pages.length
    if (rebuild) {
      thumbs.disconnect()
      strip.innerHTML = book.pages
        .map(
          (_, i) =>
            `<button draggable="true" data-page="${i}" data-cmd="page:${i}"><canvas></canvas><span>${i + 1}</span></button>`,
        )
        .join('')
    }
    const active = strip.children[s.index]
    if (old !== active) {
      old?.classList.remove('active')
      active.classList.add('active')
    }
    if (stripDirty || rebuild) {
      for (let i = 0; i < book.pages.length; i++) {
        const row = strip.children[i]
        const height = book.pages[i].height
        const factor = Math.min(110 / book.width, 140 / height)
        const image = row.querySelector('canvas')
        image.style.width = book.width * factor + 'px'
        image.style.height = height * factor + 'px'
        if (rebuild) thumbs.observe(row)
        thumbnail(i)
      }
      stripDirty = false
    } else thumbnail(s.index)
    if (el.classList.contains('show-pages') && old !== active) {
      active.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    find('.toon-footer > span').textContent = s.index + 1 + ' / ' + book.pages.length
  }
  let dragIndex
  strip.ondragstart = (e) => {
    const b = e.target.closest('[data-page]')
    if (!b) return
    dragIndex = +b.dataset.page
    e.dataTransfer.setData('text/plain', String(dragIndex))
  }
  strip.ondragover = (e) => {
    if (dragIndex != null) e.preventDefault()
  }
  strip.ondragend = () => (dragIndex = null)
  strip.ondrop = (e) => {
    e.preventDefault()
    const row = e.target.closest('[data-page]')
    if (!row || dragIndex == null) return
    const i = +row.dataset.page
    move(book.pages, dragIndex, i)
    navigate(i)
    commit()
    dragIndex = null
  }
  function act(key) {
    if (gestures.busy() || closed) return
    switch (key) {
      case 'undo':
      case 'redo':
        return step(key === 'undo' ? -1 : 1)
      case 'save':
        return exportFile()
      case 'menu':
        return toggleMenu(menu.hidden)
      case 'menuClose':
      case 'comic':
        return
      case 'drawing':
      case 'animation':
      case 'list':
      case 'openFile':
      case 'home':
        return leave(key)
      case 'pages':
      case 'options':
        showPanel(el.classList.contains('show-' + key) ? null : key)
        return
      case 'pan':
        return command(s.tool === 'pan' ? 'select' : 'pan', s, api, session, state)
      case 'fit':
      case 'in':
      case 'out':
        s.zoom = key === 'fit' ? 1 : clamp(s.zoom * (key === 'in' ? 1.25 : 0.8), 0.5, 6)
        paint()
        return
      default:
        command(key, s, api, session, state)
    }
  }
  title.oninput = () => {
    book.title = title.value
    updateTitle()
    record()
    schedule()
    buttons()
  }
  el.addEventListener(
    'pointerdown',
    (e) => {
      if (!menu.hidden && !e.target.closest('.toon-menu,.toon-head .title')) {
        toggleMenu(false)
        if (stage.contains(e.target)) e.stopPropagation()
      }
      if (el.matches('.show-pages') && !e.target.closest('.toon-pages, [data-cmd="pages"]'))
        showPanel(null)
    },
    true,
  )
  el.onclick = (e) => {
    e.stopPropagation()
    const button = e.target.closest('[data-cmd]')
    if (!button) return
    if (button.closest('.toon-menu')) toggleMenu(false)
    if (button.closest('.toon-pages') && button.dataset.cmd === 'pages')
      find('.toon-footer [data-cmd=pages]').focus()
    act(button.dataset.cmd)
  }
  el.oncancel = (e) => {
    e.preventDefault()
    if (!menu.hidden) return toggleMenu(false)
    if (el.matches('.show-options,.show-pages')) {
      const key = el.matches('.show-pages') ? 'pages' : 'options'
      showPanel(null)
      find('.toon-footer [data-cmd=' + key + ']').focus()
    } else if (s.item || s.tool !== 'select') act('select')
    else find('.toon-overlay').focus()
  }
  el.onkeydown = (e) => {
    if (!el.open) return
    e.stopPropagation()
    if (e.isComposing || e.target.matches('input,select,textarea')) return
    if (e.altKey) return
    if (!e.ctrlKey && !e.metaKey) {
      const toolbar = e.target.closest('.toon-drawing-tools')
      if (toolbar && e.key.startsWith('Arrow')) {
        e.preventDefault()
        const buttons = [...toolbar.children]
        const delta = ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 1
        const next = buttons[(buttons.indexOf(e.target) + delta + buttons.length) % buttons.length]
        for (const button of buttons) button.tabIndex = button === next ? 0 : -1
        next.focus()
        return
      }
      const tool = Object.keys(state.keys).find(
        (t) => t !== 'draw' && state.keys[t] === e.key.toUpperCase(),
      )
      if (tool) {
        e.preventDefault()
        if (!e.repeat) act(tool === 'transform' ? 'select' : 'tool:' + tool)
        return
      }
    }
    const key =
      e.ctrlKey || e.metaKey
        ? { z: e.shiftKey ? 'redo' : 'undo', y: 'redo', d: 'copy', s: 'save' }[e.key.toLowerCase()]
        : { Delete: 'remove', Backspace: 'remove', PageUp: 'prev', PageDown: 'next' }[e.key]
    if (key) {
      e.preventDefault()
      act(key)
    }
  }
  el.onkeyup = (e) => {
    if (el.open) e.stopPropagation()
  }
  const resize = new ResizeObserver(paint)
  resize.observe(stage)
  window.addEventListener('pagehide', pagehide)
  updateTitle()
  record()
  showPanel(null)
  refresh()
  if (fresh) status.textContent = '편집하면 자동 저장됩니다'
  else save()
  return {
    id: book.id,
    destroy,
    resume() {
      if (el.open) return
      closed = false
      document.body.append(el)
      el.showModal()
      refresh()
    },
  }
}
