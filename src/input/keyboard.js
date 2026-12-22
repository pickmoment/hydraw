export function bindKeyboard({ state: s, isDragging, setSpace, overlay, action, close, tool, fit }) {
  document.addEventListener('keydown', (e) => {
    if (
      document.querySelector('#modal').open ||
      e.target.matches('input,select,textarea') ||
      isDragging()
    )
      return
    const k = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key.toLowerCase()
    if (e.ctrlKey || e.metaKey) {
      const act = { z: e.shiftKey ? 'redo' : 'undo', y: 'redo', d: 'duplicate', s: 'save', o: 'load' }[k]
      if (act) {
        e.preventDefault()
        action(act)
      }
      return
    }
    if (k === ' ' && !(e.target.tagName === 'BUTTON' && e.target.matches(':focus-visible'))) {
      e.preventDefault()
      setSpace(true)
      overlay()
    }
    if (k === 'escape') {
      s.selected = null
      s.mode = 'move'
      s.picking = false
      close()
      overlay()
    }
    if (k === '0') fit()
    if (k === 'i') action('pick')
    if (k === 'delete' || k === 'backspace') action('delete')
    const t = Object.keys(s.keys).find((t) => s.keys[t] === k.toUpperCase())
    if (t) tool(t)
  })
  window.addEventListener('keyup', (e) => {
    if (e.key === ' ') {
      setSpace(false)
      overlay()
    }
  })
}
