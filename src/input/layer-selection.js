import { hit } from '../scene/hit-test.js'
import { layerEditable } from '../scene/hierarchy.js'
import { selectHit } from '../scene/selection.js'
import { icon } from '../ui/icons.js'

export function createLayerSelection(s, { art, paper, notify, rails, overlay, panels }) {
  // Place the action immediately after the canvas in the keyboard tab order.
  const hint = document.createElement('div')
  hint.className = 'layer-offer float'
  hint.setAttribute('role', 'status')
  paper.after(hint)
  const dismiss = () => {
    if (hint.firstChild) hint.replaceChildren()
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!hint.contains(e.target)) dismiss()
    },
    true,
  )
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' || (hint.contains(e.target) && ['Enter', ' '].includes(e.key))) return
    dismiss()
  })

  // Respect the top visible paint, including a locked layer masking editable art below.
  function painted(p, all) {
    return hit(s.doc, p, all ? null : s.pin, all, 4 / s.view.s, true)
  }
  function select({ l, i }, add = false) {
    if (l !== s.currentLayer) {
      if (add || !layerEditable(l) || !s.doc.layers.includes(l) || !l.items.includes(i)) return false
      s.selected = null
      s.pin = l.id
      rails()
    }
    return selectHit(s, i, add)
  }
  function offer(p) {
    const found = painted(p, true)
    if (!found) return
    const { l } = found
    if (l.locked)
      return notify(`‘${l.name}’ 레이어가 잠겨 있어요. 레이어 패널에서 잠금을 해제하세요.`, true)
    if (l === s.currentLayer) return
    notify('')
    hint.classList.toggle('upper', p.y * s.view.s + s.view.y > paper.parentElement.clientHeight / 2)
    hint.innerHTML =
      icon('Layers', 17) +
      '<span><strong></strong> 레이어에 있어요.</span><button class="primary" type="button">전환 후 선택</button>'
    hint.querySelector('strong').textContent = l.name
    const button = hint.querySelector('button')
    button.onblur = dismiss
    button.onclick = () => {
      dismiss()
      art.focus({ preventScroll: true })
      if (s.tool !== 'transform' || !select(found)) return
      overlay()
      panels()
    }
  }
  return { painted, select, offer }
}
