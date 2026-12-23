import { templates } from '../artwork/index.js'
import { project, resizeProject, ink } from '../scene/index.js'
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
}) {
  return async function action(key) {
    const [a, v] = key.split(':')
    if (state.curve) {
      if (a === 'curveCancel') return input.curve.cancel()
      if (a === 'curveFinish') return input.curve.finish()
      if (a === 'undo' || a === 'curveUndo') return input.curve.undo()
      if (
        !['hand', 'color', 'fit', 'plus', 'minus', 'cancelPick', 'inspector'].includes(a) &&
        !['panel:tool', 'panel:color', 'tool:pen'].includes(key)
      )
        input.curve.finish()
    }
    if (
      input.text.active &&
      !['color', 'pick', 'fit', 'plus', 'minus'].includes(a) &&
      !['panel:color', 'panel:tool', 'tool:text'].includes(key)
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
      case 'inspector':
        document.body.classList.toggle('collapsed')
        close()
        input.fit()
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
        state.doc = project(a === 'new' ? templates[Number(v) - 1] : null, size)
        state.pin = null
        state.color = ink
        state.sym = false
        state.symOrigin = null
        state.symAngle = 0
        state.rays = 2
        if (a === 'mission') {
          state.shape = 'circle'
          state.sub = false
          tool('blob')
        } else resetTool()
        input.fit()
        commit()
        update()
        if (a === 'mission') notify('같은 색으로 원 두 개를 겹쳐 그려 보세요.')
        break
      }
      case 'rename':
        close()
        rename()
        break

      case 'save':
        files.saveProject()
        close()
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
          showMovie(session.history.current(), modal)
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
