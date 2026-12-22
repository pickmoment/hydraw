import { templates } from '../artwork/index.js'
import { project, resizeProject, id, matrix, values, ink } from '../scene/index.js'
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
  commit,
  update,
  selected,
  notify,
  rename,
  gallery,
  resize,
  help,
  shortcuts,
}) {
  return async function action(key) {
    const [a, v] = key.split(':')
    switch (a) {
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
      case 'fit':
        input.fit()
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
        state.sym = 'none'
        tool(a === 'mission' ? 'blob' : 'pen')
        input.fit()
        commit()
        update()
        if (a === 'mission') notify('큰 원 하나와 작은 귀 두 개를 붙여 보세요.')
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
      case 'duplicate':
      case 'delete': {
        const i = selected(),
          l = state.doc.layers.find((l) => l.items.includes(i))
        if (!i || l.locked) return
        if (a === 'delete') {
          l.items.splice(l.items.indexOf(i), 1)
          state.selected = null
        } else {
          const copy = {
            ...structuredClone(i),
            id: id(),
            m: values(new DOMMatrix().translate(28, 28).multiply(matrix(i))),
          }
          l.items.push(copy)
          state.selected = copy.id
        }
        state.mode = 'move'
        commit()
        panels()
        break
      }
      case 'pick':
        close()
        state.picking = true
        notify('캔버스에서 색을 골라 주세요.')
        break
    }
  }
}
