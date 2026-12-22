import './styles/fonts.css'
import './styles/index.css'
import { project, ink } from './scene/index.js'
import { sameSize } from './shared/dimensions.js'
import { templates } from './artwork/index.js'
import { sound } from './audio/sound.js'
import { createState, selection, tools, defaultKeys } from './editor/state.js'
import { startSession } from './storage/session.js'
import { createPainter } from './editor/paint.js'
import { createActions } from './editor/actions.js'
import { createFiles } from './io/files.js'
import { setupInput } from './input/index.js'
import { showPanels } from './ui/panels/index.js'
import { createToolbar } from './ui/toolbar.js'
import { createDialogs } from './ui/dialogs.js'
import { $, btn, notify } from './ui/dom.js'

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
const { top, colors, dock, rails, status } = createToolbar({ state, session, tools, activeLayer })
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
  color,
  action: (key) => action(key),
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
  color,
  step,
  commit,
  update,
  selected,
  notify,
  rename,
  gallery,
  resize,
  help,
  shortcuts,
})

function commit() {
  if (session.history.add(state.doc)) session.persist(status)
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
  state.panel = ''
  panel.hidden = true
  for (const b of document.querySelectorAll('[data-action^="panel:"]')) b.classList.remove('active')
  rails()
}
function open(p) {
  if (state.panel !== p) panel.scrollTop = 0
  if (p === 'tool' && state.tool === 'fill') $('#toast').classList.remove('show')
  state.panel = p
  if (!p) {
    close()
    return
  }
  rails()
  panels()
}
function tool(t, explicit = false) {
  if (explicit && state.tool === t) {
    open(state.panel === 'tool' ? '' : 'tool')
    return
  }
  if (t === 'blob' && state.color === ink) state.color = state.doc.palette[1]
  if (t === 'pen' && state.tool === 'blob') state.color = state.doc.palette.at(-1)
  state.tool = t
  state.mode = 'move'
  state.picking = false
  if (t !== 'transform') state.selected = null
  close()
  input.overlay()
}
function color(c) {
  state.color = c
  const obj = selected()
  if (obj && state.tool === 'transform') {
    if (obj.fill && obj.fill !== 'none') obj.fill = c
    else obj.stroke = c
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
  state.selected = null
  state.pin = null
  state.color = ink
  state.sym = 'none'
  state.tool = 'pen'
  state.mode = 'move'
  close()
  input.fit()
  update()
  session.persist(status)
}

function panels() {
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
