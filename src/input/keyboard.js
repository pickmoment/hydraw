export function bindKeyboard({
  state: s,
  text,
  isDragging,
  setSpace,
  overlay,
  action,
  resetTool,
  tool,
}) {
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('#modal').open || isDragging() || e.isComposing || e.keyCode === 229)
      return
    if (text.active) {
      if (e.key === 'Escape') {
        e.preventDefault()
        text.cancel()
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        text.finish()
      } else if (e.code === 'KeyS' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        action('save')
      }
      return
    }
    if (e.key === 'Escape' && (s.panel === 'color' || s.picking === 'color')) {
      e.preventDefault()
      action(s.picking === 'color' ? 'cancelPick' : 'panel:color')
      document.querySelector('#art').focus({ preventScroll: true })
      return
    }
    if (e.target.matches('input,select,textarea')) return
    if (
      e.key === 'Tab' &&
      !e.shiftKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      (e.target.id === 'art' || document.body.classList.contains('focus-mode'))
    ) {
      e.preventDefault()
      if (!e.repeat) action('focusMode')
      return
    }
    if (s.curve && !s.picking && ['Enter', 'Escape', 'Backspace', 'Delete'].includes(e.key)) {
      e.preventDefault()
      action(e.key === 'Enter' ? 'curveFinish' : e.key === 'Escape' ? 'curveCancel' : 'undo')
      return
    }
    const k = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key.toLowerCase()
    if (e.ctrlKey || e.metaKey) {
      if (s.tool === 'transform' && s.ids.size && !e.altKey && !s.picking) {
        const front = e.code === 'BracketRight' || k === ']'
        if (front || e.code === 'BracketLeft' || k === '[') {
          e.preventDefault()
          const direction = front ? (e.shiftKey ? 'front' : 'forward') : e.shiftKey ? 'back' : 'backward'
          action('order:' + direction)
          return
        }
      }
      const act = {
        z: e.shiftKey ? 'redo' : 'undo',
        y: 'redo',
        c: s.tool === 'transform' && s.ids.size ? 'copy' : null,
        v: s.clipboard ? 'paste' : null,
        d: 'duplicate',
        s: 'save',
        o: 'load',
        a: 'selectAll',
        g: e.shiftKey ? 'ungroup' : 'group',
      }[k]
      if (act) {
        e.preventDefault()
        action(act)
      }
      return
    }
    if (s.tool === 'transform' && s.nodeEdit && !s.picking && !e.altKey && (k === '[' || k === ']')) {
      e.preventDefault()
      action(k === ']' ? 'scaleNodes:grow' : 'scaleNodes:shrink')
      return
    }
    if (s.tool === 'transform' && (s.ids.size || s.dividerSelection.length) && k.startsWith('arrow')) {
      const step = e.shiftKey ? 10 : 1
      const delta = {
        arrowleft: [-step, 0],
        arrowright: [step, 0],
        arrowup: [0, -step],
        arrowdown: [0, step],
      }[k]
      if (delta) {
        e.preventDefault()
        action('nudge:' + delta.join(','))
      }
      return
    }
    if (k === ' ' && !(e.target.tagName === 'BUTTON' && e.target.matches(':focus-visible'))) {
      e.preventDefault()
      setSpace(true)
      overlay()
    }
    if (k === 'escape') {
      if (s.picking === 'node' || s.picking === 'area' || s.picking === 'dividers') action('cancelPick')
      else resetTool()
    }
    if (s.picking === 'node' && (k === 'delete' || k === 'backspace' || k.startsWith('arrow'))) return
    if (k === '0') action('fit')
    if (k === '2' || e.code === 'Digit2') action('fitSelection')
    if (k === '3' && !e.repeat && !e.altKey) action('toggleSketch')
    if (k === 'i') action('pick')
    if (s.tool === 'transform' && (k === 'delete' || k === 'backspace')) {
      e.preventDefault()
      action('delete')
    }
    const t = Object.keys(s.keys).find((t) => s.keys[t] === k.toUpperCase())
    if (!t && k === 'c' && !e.altKey && !e.repeat && !document.body.classList.contains('focus-mode'))
      action('panel:color')
    if (t) {
      tool(t)
      document.querySelector('#art').focus({ preventScroll: true })
    }
  })
  window.addEventListener('keyup', (e) => {
    if (e.key === ' ' && !text.active) {
      setSpace(false)
      overlay()
    }
  })
}
