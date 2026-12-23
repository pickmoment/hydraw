import './styles/fonts.css'
import './styles/index.css'
import { project, ink } from './scene/index.js'
import { sameSize } from './shared/dimensions.js'
import { templates } from './artwork/index.js'
import { sound } from './audio/sound.js'
import { createState, selection, tools, defaultKeys, defaultTool } from './editor/state.js'
import { startSession } from './storage/session.js'
import { createPainter } from './editor/paint.js'
import { createActions } from './editor/actions.js'
import { createFiles } from './io/files.js'
import { setupInput } from './input/index.js'
import { showPanels } from './ui/panels/index.js'
import { createToolbar } from './ui/toolbar.js'
import { createInspector, syncPicker, desktop } from './ui/inspector.js'
import { createDialogs } from './ui/dialogs.js'
import { $, btn, notify } from './ui/dom.js'
import { initFonts } from './text/fonts.js'
import { selectedItems } from './scene/selection.js'
import { recolor } from './scene/object.js'

const state = createState(project(templates[0]))
const session = await startSession(state, notify)
try {
  sound.volume = Number(localStorage.getItem('hydraw-volume')) || 0
} catch {}
const { activeLayer, selected } = selection(state)
const modal = $('#modal'),
  panel = $('#panel'),
  art = $('#art')
const paint = createPainter(state, art)
const { top, colors, dock, rails, status } = createToolbar({
  state,
  session,
  tools,
  activeLayer,
  syncPicker,
})
const { dialog, rename, gallery, resize, help, shortcuts } = createDialogs({
  state,
  modal,
  tools,
  defaultKeys,
  commit,
  update,
  dock,
})
const files = createFiles({
  state,
  session,
  modal,
  file: $('#file'),
  notify,
  tool,
  commit,
  update,
  dialog,
  newDoc,
})
const input = setupInput({
  state,
  art,
  activeLayer,
  selected,
  paint,
  commit,
  notify,
  open,
  close,
  panels,
  tool,
  resetTool,
  color,
  action: (key) => action(key),
})
const inspect = createInspector({
  state,
  activeLayer,
  selected,
  tools,
  input,
  commit,
  open,
  close,
  color,
  paint,
  panels,
  rails,
  colors,
  dock,
  btn,
  notify,
})
const action = createActions({
  state,
  session,
  modal,
  files,
  input,
  open,
  close,
  panels,
  tool,
  resetTool,
  color,
  step,
  commit,
  update,
  notify,
  rename,
  gallery,
  resize,
  help,
  shortcuts,
})

function commit() {
  if (session.history.add(state.doc)) {
    session.persist(status)
    inspect.previewLayers()
  }
  paint()
  input.overlay()
}
function update() {
  top()
  rails()
  paint()
  input.overlay()
  panels()
}
function close() {
  const wasSym = state.panel === 'sym'
  state.panel = ''
  if (wasSym) input.overlay()
  panel.hidden = true
  panel.replaceChildren()
  for (const b of document.querySelectorAll('[data-action^="panel:"]')) b.classList.remove('active')
  rails()
  inspect()
}
function open(p) {
  if (p && state.picking) {
    state.picking = false
    input.overlay()
  }
  if (p && !['file', 'export', 'sound'].includes(p) && document.body.classList.contains('collapsed')) {
    document.body.classList.remove('collapsed')
    input.fit()
  }
  if (state.panel !== p) {
    panel.scrollTop = 0
    $('#inspector').scrollTop = 0
  }
  if (p === 'tool' && state.tool === 'fill') $('#toast').classList.remove('show')
  if (!p) {
    close()
    return
  }
  const symChanged = state.panel === 'sym' || p === 'sym'
  state.panel = p
  if (symChanged) input.overlay()
  rails()
  panels()
}
function resetTool() {
  state.selected = null
  tool(defaultTool)
}
function tool(t, explicit = false) {
  if (state.curve && t !== 'pen') input.curve.finish()
  if (state.hand) explicit = false
  state.hand = false
  if (explicit && state.tool === t) {
    open(state.panel === 'tool' ? '' : 'tool')
    return
  }
  if (t === 'blob' && state.color === ink) state.color = state.doc.palette[1]
  if (t === 'pen' && state.tool === 'blob') state.color = state.doc.palette.at(-1)
  $('#inspector').scrollTop = 0
  state.tool = t
  state.mode = 'move'
  state.picking = false
  if (t !== 'transform') state.selected = null
  if (
    t === 'text' &&
    !input.text.active &&
    (!desktop.matches || document.body.classList.contains('collapsed'))
  )
    open('tool')
  else close()
  input.overlay()
}
function color(c) {
  state.color = c
  if (state.curve) input.overlay()
  if (input.text.active) input.text.refresh()
  if (state.ids.size && state.tool === 'transform') {
    for (const obj of selectedItems(state)) recolor(obj, c)
    commit()
  }
  colors()
  dock()
}
function step(dir) {
  const doc = session.history.step(dir)
  if (!doc) return
  const refit = !sameSize(doc, state.doc)
  state.doc = doc
  state.selected = null
  state.mode = 'move'
  if (!doc.layers.some((l) => l.id === state.pin)) state.pin = null
  if (refit) input.fit()
  update()
  session.persist(status)
}

function newDoc(history) {
  session.history = history
  state.doc = history.get()
  state.pin = null
  state.color = ink
  state.sym = false
  state.symOrigin = null
  state.symAngle = 0
  state.rays = 2
  resetTool()
  input.fit()
  update()
  session.persist(status)
}

function panels() {
  inspect()
  if (!state.panel) {
    panel.hidden = true
    return
  }
  const y = panel.scrollTop
  showPanels({
    state,
    panel,
    btn,
    tools,
    activeLayer,
    selected,
    notify,
    paint,
    commit,
    rails,
    colors,
    dock,
    input,
    open,
    close,
    rename,
    update,
    color,
  })
  panel.scrollTop = y
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]')
  if (b && !b.disabled) action(b.dataset.action)
})

input.fit()
update()
initFonts()
  .then(() => {
    if (state.tool === 'text') panels()
  })
  .catch(() => notify('이 브라우저의 저장된 글꼴을 열지 못했어요.'))
