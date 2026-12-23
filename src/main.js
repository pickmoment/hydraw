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
import { positionToolPanel, showPanels } from './ui/panels/index.js'
import { createToolbar } from './ui/toolbar.js'
import { createDialogs } from './ui/dialogs.js'
import { $, btn, notify } from './ui/dom.js'
import { initFonts } from './text/fonts.js'
import { selectedItems } from './scene/selection.js'
import { recolor } from './scene/object.js'

const state = createState(project(templates[0]))
const session = await startSession(state, notify, () => status())
const { drawings } = session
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
})
const {
  dialog,
  rename,
  gallery,
  drawingList,
  drawingName,
  confirmDrawingDelete,
  resize,
  help,
  shortcuts,
} = createDialogs({
  state,
  modal,
  drawings,
  tools,
  defaultKeys,
  commit,
  update,
  dock,
})
const files = createFiles({
  state,
  drawings,
  modal,
  file: $('#file'),
  notify,
  tool,
  commit,
  update,
  dialog,
  displayDoc,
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
  displayDoc,
  renameDrawing,
  canvasView,
  commit,
  update,
  notify,
  gallery,
  drawingList,
  drawingName,
  confirmDrawingDelete,
  resize,
  help,
  shortcuts,
})

function commit() {
  if (drawings.add(state.doc)) session.persist()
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
}
function open(p) {
  if (p && state.picking) {
    state.picking = false
    input.overlay()
  }
  if (state.panel !== p) panel.scrollTop = 0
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
  state.tool = t
  state.mode = 'move'
  state.picking = false
  if (t !== 'transform') state.selected = null
  if (t === 'text') open('tool')
  else close()
  input.overlay()
}
function color(c) {
  state.color = c
  if (state.curve) input.overlay()
  else if (state.tool === 'pen') input.updateDrawingCursor()
  if (input.text.active) input.text.refresh()
  if (state.ids.size && state.tool === 'transform') {
    for (const obj of selectedItems(state)) recolor(obj, c)
    commit()
  }
  colors()
  dock()
}
function step(dir) {
  const doc = drawings.step(dir)
  if (!doc) return
  const refit = !sameSize(doc, state.doc)
  state.doc = doc
  state.selected = null
  state.mode = 'move'
  if (!doc.layers.some((l) => l.id === state.pin)) state.pin = null
  if (refit) input.fit()
  update()
  session.persist()
}

function displayDoc(doc, nextTool = defaultTool) {
  state.doc = doc
  state.pin = null
  state.color = ink
  state.sym = false
  state.symOrigin = null
  state.symAngle = 0
  state.rays = 2
  state.selected = null
  tool(nextTool)
  input.fit()
  update()
  session.persist()
}

function renameDrawing(id, name) {
  if (!drawings.rename(id, name)) return
  if (id === drawings.id()) {
    state.doc.name = name
    top()
  }
  session.persist()
}

function canvasView() {
  document.body.classList.toggle('canvas-view')
  if (['file', 'export'].includes(state.panel)) close()
  else rails()
  input.fit()
  panels()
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
window.addEventListener('resize', () => positionToolPanel(panel))
new ResizeObserver(() => positionToolPanel(panel)).observe(panel)

update()
input.fit()
initFonts()
  .then(() => {
    if (state.tool === 'text') panels()
  })
  .catch(() => notify('이 브라우저의 저장된 글꼴을 열지 못했어요.'))
