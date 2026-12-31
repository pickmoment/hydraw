import './styles/fonts.css'
import './styles/index.css'
import { project, ink } from './scene/index.js'
import { sameSize } from './shared/dimensions.js'
import { templates } from './artwork/index.js'
import { sound } from './audio/sound.js'
import { createState, selection, tools, defaultKeys, defaultTool } from './editor/state.js'
import { startSession } from './storage/session.js'
import { Drawings } from './storage/drawings.js'
import { createPainter } from './editor/paint.js'
import { setupParts } from './editor/parts.js'
import { createActions } from './editor/actions.js'
import { createFiles } from './io/files.js'
import { setupInput } from './input/index.js'
import { isPopover, positionToolPanel, showPanels } from './ui/panels/index.js'
import { drawLayerPreviews } from './ui/panels/layer-previews.js'
import { createStudio } from './ui/panels/studio.js'
import { createToolbar } from './ui/toolbar.js'
import { createInstallButton } from './ui/install.js'
import { createDialogs } from './ui/dialogs.js'
import { managePalettes } from './ui/panels/palettes.js'
import { $, btn, notify, hintOnce } from './ui/dom.js'
import { initFonts } from './text/fonts.js'
import { selectedItems } from './scene/selection.js'
import { paintFaces, changeFaces, tintSelection } from './scene/selected-paint.js'
import { isPen } from './scene/source.js'
import { pickerHex } from './scene/gradient.js'
import { createStudioMenu, loadPigment } from './watercolor/panel.js'

const installButton = createInstallButton()
const state = createState(project(templates[0]))
const starterId = state.doc.docId
const session = await startSession(state, notify, () => status())
let { drawings } = session
try {
  sound.volume = Number(localStorage.getItem('hydraw-volume')) || 0
} catch {}
const { activeLayer, selected } = selection(state)
const modal = $('#modal'),
  panel = $('#panel'),
  art = $('#art')
const paint = createPainter(state, art)
const { top, colors, dock, rails, status, summary, rememberColor } = createToolbar({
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
  saveRecovery,
  resize,
  help,
  shortcuts,
} = createDialogs({
  state,
  modal,
  session,
  tools,
  defaultKeys,
  commit,
  update,
})
const files = createFiles({
  state,
  getDrawings: () => drawings,
  modal,
  file: $('#file'),
  notify,
  tool,
  commit,
  update,
  dialog,
  displayDoc,
  editLooks,
  ensureSketchVisible,
})
function ensureSketchVisible() {
  if (!state.showDividers) studio.toggleSketch()
}

async function editLooks(layerId) {
  const { doc } = state
  try {
    const { openArtLooks } = await import('./ui/art-looks.js')
    if (state.doc !== doc || modal.open || input.isDragging()) return
    openArtLooks({
      state,
      modal,
      dialog,
      layerId,
      commit: () => {
        input.fill.clear()
        commit()
      },
      update,
      notify,
    })
  } catch {
    notify('화풍 편집을 열지 못했어요. 다시 시도해 주세요.')
  }
}
const input = setupInput({
  state,
  rails,
  ensureSketchVisible,
  restoreGesture: () => (state.animation?.history ?? drawings.history).get(),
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
  refreshPalette: colors,
  action: (key) => action(key),
})
const context = {
  state,
  dialog,
  installButton,
  getFrame: () => (state.animation?.history ?? drawings.history).frame,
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
  summary,
}
const studio = createStudio(context, panels)
createStudioMenu(state)
context.toggleSketch = studio.toggleSketch
context.preference = studio.preference
$('#inspector').addEventListener('input', summary)
$('#inspector').addEventListener('focusout', summary)
const parts = setupParts({ ...context, tool, panels, modal, dialog })
input.parts = parts
const action = createActions({
  status,
  editComicDrawing,
  parts,
  editLooks,
  dialog,
  palettes: () => managePalettes({ state, modal, dialog, commit, update }),
  focusMode: studio.focusMode,
  toggleSketch: studio.toggleSketch,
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
  saveRecovery,
  resize,
  help,
  shortcuts,
})

let layerUpdate
function persistActive() {
  if (state.comicDraft) status()
  else session.persist()
}

// A panel uses the studio's regular tools and history, but never appends
// edits to the user's active drawing or its cross-document undo trail.
function editComicDrawing(doc, start) {
  const original = {
    doc: state.doc,
    tool: state.tool,
    color: state.color,
    ids: state.ids,
    sym: state.sym,
    symOrigin: state.symOrigin,
    symAngle: state.symAngle,
    rays: state.rays,
    perspective: state.perspective,
    traceMode: state.traceMode,
    showDividers: state.showDividers,
  }
  const draft = new Drawings(doc)
  const bar = document.createElement('div')
  bar.className = 'comic-return'
  bar.innerHTML =
    '<button data-action="comicCancel" class="soft">취소</button><button data-action="comicApply" class="primary">만화에 적용</button>'
  $('#top').prepend(bar)
  const guard = (event) => {
    if (draft.history.index > 0 || input.text.active || state.curve) {
      event.preventDefault()
      event.returnValue = true
    }
  }
  window.addEventListener('beforeunload', guard)
  return new Promise((resolve) => {
    drawings = draft
    state.comicDraft = {
      drawings,
      finish(apply) {
        if (input.isDragging() || modal.open) return
        if (
          !apply &&
          draft.history.index > 0 &&
          !confirm('이번 그림 편집을 취소하고 만화로 돌아갈까요?')
        )
          return
        const result = apply ? draft.history.get() : null
        window.removeEventListener('beforeunload', guard)
        bar.remove()
        close()
        drawings = session.drawings
        state.comicDraft = null
        displayDoc(original.doc, original.tool, false)
        Object.assign(state, original)
        update()
        resolve(result)
      },
    }
    const initial = start === 'draw' ? 'pen' : Object.hasOwn(tools, start) ? start : defaultTool
    displayDoc(draft.history.get(), initial, false)
    // A closed comic dialog can retain focus until the next render.
    // Route shortcuts to the draft as soon as its canvas is available.
    art.focus({ preventScroll: true })
    if (initial === 'wash') $('#dock [data-action="tool:wash"]').click()
    if (['parts', 'addFigure', 'addSolid'].includes(start)) action(start)
  })
}

function commit(previousLayer) {
  const change =
    typeof previousLayer === 'string' && previousLayer !== state.pin
      ? [previousLayer, state.pin]
      : undefined
  if (state.animation ? state.animation.commit() : drawings.add(state.doc, change)) {
    if (!state.animation) persistActive()
    if (state.panel === 'layers' && !layerUpdate)
      layerUpdate = requestAnimationFrame(() => {
        layerUpdate = null
        if (state.panel === 'layers') drawLayerPreviews(panel, state.doc, context.getFrame())
      })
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
let panelTrigger
function close() {
  const returnFocus = panel.contains(document.activeElement)
  const wasSym = state.panel === 'sym'
  state.panel = ''
  if (wasSym) input.overlay()
  for (const b of document.querySelectorAll('[data-action^="panel:"]')) b.classList.remove('active')
  rails()
  studio.render()
  panel.hidden = true
  panel.style.translate = ''
  panel.replaceChildren()
  if (returnFocus && panelTrigger) {
    // The dock and inspector buttons may have been rebuilt while the panel was open.
    const target = panelTrigger.getClientRects().length
      ? panelTrigger
      : [...document.querySelectorAll('[data-action]')].find(
          (b) => b.dataset.action === panelTrigger.dataset.action && b.getClientRects().length,
        )
    ;(target ?? art).focus({ preventScroll: true })
  }
  panelTrigger = null
}
function open(p) {
  if (p && parts.isOpen()) parts.close()
  if (p && state.picking) {
    state.picking = false
    input.overlay()
  }
  if (p === 'tool' && state.tool === 'fill') $('#toast').classList.remove('show')
  if (!p) {
    close()
    return
  }
  const changed = state.panel !== p
  const keepInspector = isPopover(p) && (!state.panel || isPopover(state.panel))
  const trigger = document.activeElement
  const inside = panel.contains(trigger)
  if (changed && !inside) panelTrigger = trigger.closest('button[data-action], #art')
  const keyboard = trigger.matches('button:focus-visible')
  const symChanged = state.panel === 'sym' || p === 'sym'
  state.panel = p
  if (symChanged) input.overlay()
  rails()
  // Opening a floating menu doesn't change the underlying tool or its previews.
  if (keepInspector) showPanels(context)
  else panels()
  if (changed) {
    if (!panel.classList.contains('inline-tool-settings')) panel.scrollTop = 0
    if (p === 'layers' && (keyboard || !trigger.closest('.layer-button'))) {
      panel.querySelector('.current .grow')?.focus({ preventScroll: true })
      return
    }
    const advanced =
      trigger.classList.contains('detail-button') && panel.querySelector('.advanced-settings')
    if (advanced) {
      advanced.open = true
      const summary = advanced.querySelector('summary')
      summary.scrollIntoView({ block: 'center' })
      summary.focus({ preventScroll: true })
      return
    }
    if (
      panel.classList.contains('popover') ||
      inside ||
      (keyboard && !trigger.classList.contains('tool') && !input.text.active)
    ) {
      const first = [
        ...panel.querySelectorAll(
          ':is(#panel-body, #properties) :is(button, select, input):enabled:not(.panel-close, .menu-sections button)',
        ),
      ].find((item) => item.getClientRects().length)
      ;(first ?? panel.querySelector('.panel-close')).focus({ preventScroll: true })
    }
  }
}
function resetTool() {
  state.selected = null
  tool(defaultTool)
}
function tool(t, explicit = false, keepSettings = false) {
  if ((t !== 'transform' || explicit) && parts.isOpen()) parts.close()
  if (state.dividerSelection.length && t !== state.tool) notify('')
  if (state.curve && t !== state.tool) input.curve.finish()
  if (t !== 'sketch' || state.tool !== 'sketch') {
    input.sketch.clear()
    state.eraseDivider = false
  }
  if (t !== 'fill') input.fill.clear()
  if (state.hand) explicit = false
  state.hand = false
  if (explicit && state.tool === t) {
    open(state.panel === 'tool' ? '' : 'tool')
    return
  }
  // A just-drawn stroke also has an id. Only carry intentional selections.
  const carry =
    (state.tool === 'transform' || state.editingSelection) &&
    (state.ids.size || state.faceSelection?.size) &&
    ['fill', 'pen', 'touch', 'eraser'].includes(t)
  // A selection with no compatible targets must not block a new stroke or fill.
  const edit =
    carry &&
    (t !== 'pen' || state.currentLayer.items.some((item) => state.ids.has(item.id) && isPen(item))) &&
    (t !== 'fill' || (!selected()?.text && paintFaces(state).length > 0))
  if (t !== 'transform' && !edit) state.selected = null
  state.editingSelection = !!edit
  state.fromStudio = t === 'sketch' && state.tool === 'wash'
  state.tool = t
  if (t !== 'wash' && state.view.rotation) input.rotate(0)
  state.mode = 'move'
  state.picking = false
  if (keepSettings || t === 'text' || (state.editingProperties && !$('#inspector').offsetWidth))
    open('tool')
  else close()
  if (explicit && !state.panel && !$('#inspector').offsetWidth)
    hintOnce('settings', '선택한 도구를 한 번 더 누르면 설정이 열려요.')
  input.overlay()
}
function color(c) {
  if (state.tool === 'wash') {
    loadPigment(state.wash, pickerHex(c))
    if (state.panel !== 'color') panels()
    input.overlay()
    dock()
    return
  }
  rememberColor(state.color)
  rememberColor(c)
  state.color = c
  if (state.editingProperties || (state.tool === 'transform' && state.faceSelection)) {
    if (state.tool === 'pen') {
      for (const item of selectedItems(state).filter(isPen)) item.fill = c
    } else changeFaces(paintFaces(state), 'fill', c)
    commit()
    if (state.panel !== 'color') panels()
  } else if (state.tool === 'fill') {
    if (state.fillStyle.type === 'solid' && !state.editingFill) input.fill.endEdit()
    else input.fill.updateStyle(true)
    if (state.panel !== 'color') panels()
  }
  if (state.curve) input.overlay()
  else if (state.tool === 'pen' || state.tool === 'fill') input.updateDrawingCursor()
  if (input.text.active) input.text.refresh()
  if (state.ids.size && state.tool === 'transform') {
    tintSelection(selectedItems(state), c)
    commit()
    if (!state.panel || state.panel === 'tool') panels()
  }
  colors()
  dock()
  const background = panel.querySelector('.layer-background')
  if (background) background.textContent = '배경색 적용 ' + state.color
}
// Queue key repeats only for the frame that is waiting for IndexedDB.
// A new edit can be undone immediately, even if the old read is pending.
let pendingStep
async function step(dir) {
  if (state.animation) return state.animation.send(dir < 0 ? 'undo' : 'redo')
  const { history } = drawings
  const { frame } = history
  const { doc } = state
  if (pendingStep?.frame === frame && pendingStep.doc === doc) {
    pendingStep.queue.push(dir)
    return
  }
  const target = !history.records[history.index + dir] && drawings.neighbor(dir)
  if (!target || drawings.isLoaded(target)) return applyStep(dir)

  const request = { frame, doc, queue: [] }
  pendingStep = request
  const loaded = await session.ensureDrawing(target)
  if (pendingStep !== request) return
  pendingStep = null
  if (
    !loaded ||
    doc !== state.doc ||
    frame !== drawings.history.frame ||
    target !== drawings.neighbor(dir) ||
    input.isDragging() ||
    input.text.active ||
    state.curve ||
    modal.open
  )
    return
  applyStep(dir)
  for (const next of request.queue) step(next)
}

function applyStep(dir) {
  const { history } = drawings
  const change = history.records[history.index + (dir > 0 ? 1 : 0)]?.layerChange
  const active = state.pin
  const doc = drawings.step(dir)
  if (!doc) return
  const refit = !sameSize(doc, state.doc)
  const previousFaces = state.faceSelection && paintFaces(state)
  state.doc = doc
  if (change && history === drawings.history && active === change[dir < 0 ? 1 : 0])
    state.pin = change[dir < 0 ? 0 : 1]
  input.fill.clear()
  input.sketch.clear()
  // Style undo leaves the same targets editable. Never reuse a patch
  // index after a history step changes its path or its parent.
  const nextFaces = previousFaces && paintFaces(state)
  const retain =
    active === state.pin &&
    (previousFaces
      ? previousFaces.length > 0 &&
        nextFaces.length === previousFaces.length &&
        previousFaces.every(({ item, index, source }, n) => {
          const next = nextFaces[n]
          return (
            next.item.id === item.id &&
            next.item.d === item.d &&
            next.index === index &&
            next.source.d === source.d
          )
        })
      : state.editingSelection && selectedItems(state).length === state.ids.size)
  if (!retain) state.selected = null
  state.mode = 'move'
  if (refit) input.fit()
  update()
  persistActive()
}

function displayDoc(doc, nextTool = defaultTool, persist = true) {
  if (parts.isOpen()) parts.close()
  state.curve = null
  state.traceMode = false
  state.perspective = []
  state.ruler = null
  state.rulerByKind = null
  if (state.dividerMode === 'ruler') state.dividerMode = 'free'
  input.fill.clear()
  input.sketch.clear()
  state.doc = doc
  state.wash.guide = 'free'
  state.color = ink
  state.sym = false
  state.symOrigin = null
  state.symAngle = 0
  state.rays = 2
  state.selected = null
  tool(nextTool)
  input.fit()
  update()
  if (persist) persistActive()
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
  if (parts.isOpen()) parts.refresh()
  if (studio.render()) return
  if (!state.panel) {
    panel.hidden = true
    return
  }
  const y = panel.scrollTop
  showPanels(context)
  panel.scrollTop = y
}

document.addEventListener('click', (e) => {
  const outside =
    !panel.hidden && panel.classList.contains('popover') && !e.composedPath().includes(panel)
  const previous = state.panel
  const b = e.target.closest('[data-action]')
  if (b && !b.disabled && !b.hasAttribute('popovertarget')) {
    input.cancelFinger()
    action(b.dataset.action)
    if (e.detail && b.dataset.action.startsWith('tool:') && !input.text.active)
      art.focus({ preventScroll: true })
  }
  if (outside && previous === state.panel) close()
})
window.addEventListener('resize', () => positionToolPanel(panel))
new ResizeObserver(() => positionToolPanel(panel)).observe(panel)

update()
input.fit()
if (state.doc.docId === starterId)
  hintOnce('welcome', '예제 그림에서 편집할 레이어를 고르거나 제목 메뉴에서 ‘새 그림’을 선택하세요.')
initFonts()
  .then(() => {
    if (state.tool === 'text') panels()
  })
  .catch(() => notify('이 브라우저의 저장된 글꼴을 열지 못했어요.'))
