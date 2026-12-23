import { templates } from '../artwork/index.js'
import { project, resizeProject } from '../scene/index.js'
import { selectable, editSelection } from '../scene/selection.js'
import { readSize } from '../ui/size.js'

export function createActions({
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
}) {
  const { drawings } = session
  return async function action(key) {
    const [a, v] = key.split(':')
    if (state.curve) {
      if (a === 'curveCancel') return input.curve.cancel()
      if (a === 'curveFinish') return input.curve.finish()
      if (a === 'undo' || a === 'curveUndo') return input.curve.undo()
      if (
        !['hand', 'color', 'fit', 'plus', 'minus', 'cancelPick', 'canvasView'].includes(a) &&
        !['panel:color', 'tool:pen'].includes(key)
      )
        input.curve.finish()
    }
    if (
      input.text.active &&
      !['color', 'pick', 'fit', 'plus', 'minus', 'canvasView'].includes(a) &&
      !['panel:color', 'tool:text'].includes(key)
    ) {
      if (!(await input.text.finish())) return
    }
    switch (a) {
      case 'hand':
        state.hand = !state.hand
        state.picking = false
        close()
        input.overlay()
        break
      case 'panel':
        open(state.panel === v ? '' : v)
        break
      case 'tool':
        tool(v, true)
        break
      case 'color':
        color(v)
        if (state.panel === 'color') panels()
        break
      case 'cancelPick':
        state.picking = false
        notify('')
        input.overlay()
        panels()
        break
      case 'fit':
        state.picking = false
        input.fit()
        panels()
        break
      case 'canvasView':
        canvasView()
        break
      case 'fitSelection':
        input.fitSelection()
        break
      case 'plus':
      case 'minus':
        input.zoom(a === 'plus' ? 1.2 : 1 / 1.2)
        break
      case 'undo':
      case 'redo':
        step(a === 'undo' ? -1 : 1)
        break
      case 'dismiss':
        modal.close()
        break
      case 'gallery':
        close()
        gallery()
        break
      case 'drawingList':
        close()
        drawingList()
        break
      case 'drawingOpen': {
        const doc = drawings.open(decodeURIComponent(v))
        modal.close()
        if (doc) displayDoc(doc)
        break
      }
      case 'rename':
      case 'drawingRename': {
        const id = v ? decodeURIComponent(v) : drawings.id()
        const doc = drawings.get(id)
        if (!doc) return
        close()
        drawingName(
          doc.name,
          (name) => {
            renameDrawing(id, name)
            if (v) drawingList()
            else modal.close()
          },
          !!v,
        )
        break
      }
      case 'drawingDelete': {
        const id = decodeURIComponent(v)
        const doc = drawings.get(id)
        if (doc) confirmDrawingDelete(id, doc.name)
        break
      }
      case 'drawingRemove': {
        const id = decodeURIComponent(v)
        const active = id === drawings.id()
        const doc = drawings.remove(id)
        if (active) displayDoc(doc ?? drawings.create(project()))
        else session.persist()
        drawingList()
        break
      }
      case 'resize':
        close()
        resize()
        break
      case 'applySize': {
        const size = readSize(modal)
        if (!size) return
        resizeProject(state.doc, size, modal.querySelector('#resizeMode').value)
        modal.close()
        state.selected = null
        state.mode = 'move'
        input.fit()
        commit()
        update()
        break
      }
      case 'new':
      case 'mission': {
        const size = a === 'new' ? readSize(modal) : undefined
        if (a === 'new' && !size) return
        modal.close()
        const doc = drawings.create(project(a === 'new' ? templates[Number(v) - 1] : null, size))
        if (a === 'mission') {
          state.shape = 'circle'
          state.sub = false
        }
        displayDoc(doc, a === 'mission' ? 'blob' : undefined)
        if (a === 'mission') notify('같은 색으로 원 두 개를 겹쳐 그려 보세요.')
        break
      }

      case 'save':
        files.saveProject()
        if (['file', 'export'].includes(state.panel)) close()
        break
      case 'load':
        if (v === 'gallery') modal.close()
        close()
        files.load()
        break
      case 'svg':
        close()
        try {
          await files.saveSVG()
        } catch {
          notify('SVG 파일을 만들지 못했어요.')
        }
        break
      case 'png':
        files.savePNG(+document.querySelector('#scale').value, document.querySelector('#alpha').checked)
        close()
        break
      case 'movie': {
        close()
        try {
          const { showMovie } = await import('../movie/index.js')
          showMovie(drawings.history, modal)
        } catch {
          notify('타임랩스를 열지 못했어요.')
        }
        break
      }
      case 'help':
        close()
        help()
        break
      case 'keys':
        shortcuts()
        break
      case 'selectAll':
        if (state.tool !== 'transform') tool('transform')
        state.ids = new Set(selectable(state).map((i) => i.id))
        state.mode = 'move'
        input.overlay()
        panels()
        break
      case 'group':
      case 'ungroup':
      case 'nudge':
      case 'duplicate':
      case 'delete':
        if (editSelection(state, a, v)) {
          commit()
          panels()
        }
        break
      case 'pick':
        state.hand = false
        close()
        state.picking = 'color'
        input.overlay()
        notify('캔버스에서 색을 골라 주세요.')
        break
    }
  }
}
