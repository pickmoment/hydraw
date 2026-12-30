function navigateButtons(e, buttons, toolbar = false, columns = 1) {
  const index = buttons.indexOf(e.target)
  const next = {
    Home: 0,
    End: buttons.length - 1,
    ArrowUp: index - columns,
    ArrowDown: index + columns,
    ArrowLeft: index - 1,
    ArrowRight: index + 1,
  }[e.key]
  if (index < 0 || next === undefined) return false
  e.preventDefault()
  const target = buttons[(next + buttons.length) % buttons.length]
  if (toolbar) {
    e.target.tabIndex = -1
    target.tabIndex = 0
  }
  target.focus()
  return true
}

const keyName = (e) => (/^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key.toLowerCase())

export function bindKeyboard({
  sketch,
  holdEraser,
  parts,
  state: s,
  close,
  text,
  isDragging,
  beginKeyStroke,
  endKeyStroke,
  cancelFillPick,
  setSpace,
  overlay,
  action,
  resetTool,
  tool,
}) {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && endKeyStroke?.(true)) {
      e.preventDefault()
      return
    }
    if (
      document.querySelector('dialog[open]')?.open ||
      isDragging() ||
      e.isComposing ||
      e.keyCode === 229 ||
      e.altKey
    )
      return
    // Leave Escape and activation to the native popover, even over a tool panel.
    const media = document.getElementById('studio-media')
    if (media?.matches(':popover-open')) {
      navigateButtons(e, [...media.querySelectorAll('button')], false, 3)
      return
    }
    if (e.key === 'Enter' && e.target.id === 'art' && parts?.().armed) {
      e.preventDefault()
      if (!e.repeat) parts().place({ x: s.doc.width / 2, y: s.doc.height / 2 })
      return
    }
    if (e.key === 'Escape' && parts?.().isOpen()) {
      e.preventDefault()
      if (!parts().cancel()) parts().close()
      return
    }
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
    if (e.key === 'Escape' && s.fillPick) {
      e.preventDefault()
      cancelFillPick()
      return
    }
    if (e.key === 'Escape' && (s.picking === 'color' || s.picking === 'vanishing')) {
      e.preventDefault()
      action('cancelPick')
      document.querySelector('#art').focus({ preventScroll: true })
      return
    }
    if (
      e.key === 'Escape' &&
      (s.editingSelection || s.faceSelection) &&
      !e.target.closest('#panel.popover') &&
      !s.picking &&
      !e.target.matches('input,select,textarea')
    ) {
      e.preventDefault()
      resetTool()
      return
    }
    if (e.key === 'Escape' && s.panel && !s.picking && (!s.curve || e.target.matches('#panel *'))) {
      e.preventDefault()
      close()
      return
    }
    const command = e.ctrlKey || e.metaKey
    const plain = !command
    const popover = e.target.matches('#panel.popover *')
    if (popover && plain) {
      const items = [...document.querySelectorAll('#panel :is(button, input, select):enabled')].filter(
        (item) => item.getClientRects().length,
      )
      if (e.key === 'Tab' && e.target === (e.shiftKey ? items[0] : items.at(-1))) {
        // Resume the page's normal tab order at the button that opened the menu.
        close()
        return
      }
      if (
        s.panel === 'file' &&
        e.target.matches('button, input[type=checkbox]') &&
        navigateButtons(e, items)
      )
        return
    }
    // Allow a stroke directly after adjusting a brush slider. Text fields
    // and selects still own their letters, even with the mouse over the art.
    const k = keyName(e)
    if (
      s.sketching &&
      !popover &&
      !e.target.matches('input:not([type=range],[type=checkbox]),select,textarea')
    ) {
      if (k === 'escape' && (s.sketchTask || s.dividerEdit)) {
        e.preventDefault()
        sketch.action('done')
        return
      }
      if (plain && k === 'x' && !Object.values(s.keys).includes('X')) {
        e.preventDefault()
        if (!e.repeat) holdEraser()
        return
      }
    }
    if (plain && !popover && s.keys.draw === k.toUpperCase()) {
      if (
        !e.repeat &&
        !e.defaultPrevented &&
        !e.target.isContentEditable &&
        !e.target.matches('input:not([type=range],[type=checkbox]),select,textarea')
      )
        beginKeyStroke(e)
      return
    }
    // Space belongs to the checkbox. Keep drawing shortcuts available after a toggle.
    if (
      e.target.matches('.trace-option input, .layer-check input, .fill-options input[type=checkbox]')
    ) {
      if (e.key === ' ') return
    } else if (e.target.matches('input,select,textarea')) return
    if (
      e.target.matches('#panel[data-pos="layers"] *') &&
      ['Delete', 'Backspace', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
    )
      return
    if (plain && e.key === '?') {
      e.preventDefault()
      if (!e.repeat) action('help')
      return
    }
    if (popover && !command) return
    if (e.target.matches('summary') && ['Enter', ' '].includes(e.key)) return
    if (plain && !e.shiftKey && e.key === 'Tab' && e.target.matches('#dock [aria-expanded="true"]')) {
      e.preventDefault()
      document.querySelector('#panel .panel-close').focus()
      return
    }
    if (
      plain &&
      e.target.matches('#dock button') &&
      navigateButtons(e, [...document.querySelectorAll('#dock button')], true)
    )
      return
    if (plain && !e.shiftKey && e.key === '1') {
      e.preventDefault()
      if (!e.repeat) action('focusMode')
      return
    }
    if (s.curve && !s.picking && ['Enter', 'Escape', 'Backspace', 'Delete'].includes(e.key)) {
      e.preventDefault()
      action(e.key === 'Enter' ? 'curveFinish' : e.key === 'Escape' ? 'curveCancel' : 'undo')
      return
    }
    const editingSelection =
      s.tool === 'transform' && !s.picking && (s.ids.size || s.dividerSelection?.length)
    if (command) {
      if (editingSelection && s.ids.size) {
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
        c: editingSelection ? 'copy' : null,
        v: s.clipboard ? (e.shiftKey ? 'paste:here' : 'paste') : null,
        d: editingSelection && !e.shiftKey ? 'duplicate' : null,
        s: 'save',
        o: 'load',
        a: 'selectAll',
        g:
          editingSelection && s.dividerSelection?.length > 1
            ? e.shiftKey
              ? 'partEdit:ungroup'
              : 'partEdit:group'
            : editingSelection && s.ids.size
              ? e.shiftKey
                ? 'ungroup'
                : 'group'
              : null,
      }[k]
      if (act) {
        e.preventDefault()
        action(act)
      }
      return
    }
    if (editingSelection && s.nodeEdit && (k === '[' || k === ']')) {
      e.preventDefault()
      action(k === ']' ? 'scaleNodes:grow' : 'scaleNodes:shrink')
      return
    }
    if (editingSelection && k.startsWith('arrow')) {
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
      else if (s.fillCheck) s.fillCheck.close()
      else if (document.body.classList.contains('focus-mode') && !s.hand && !s.picking)
        action('focusMode')
      else resetTool()
    }
    if (s.picking === 'node' && (k === 'delete' || k === 'backspace' || k.startsWith('arrow'))) return
    if (k === '0') action('fit')
    if (k === '2' || e.code === 'Digit2') action('fitSelection')
    if (k === '3' && !e.repeat) action('toggleSketch')
    if (k === 'i') action('pick')
    if (editingSelection && (k === 'delete' || k === 'backspace')) {
      e.preventDefault()
      action('delete')
    }
    const t = Object.keys(s.keys).find((t) => s.keys[t] === k.toUpperCase())
    if (!t && k === 'l' && plain && !e.repeat && !document.body.classList.contains('focus-mode')) {
      e.preventDefault()
      action('panel:layers')
      return
    }
    if (!t && k === 'c' && !e.repeat && !document.body.classList.contains('focus-mode'))
      action('panel:color')
    if (t) {
      tool(t)
      document.querySelector('#art').focus({ preventScroll: true })
    }
  })
  window.addEventListener('keyup', (e) => {
    if (keyName(e) === 'x' && s.quickErase) sketch.hold(false)
    if (keyName(e).toUpperCase() === s.keys.draw) endKeyStroke(false)
    if (e.key === ' ' && !text.active) {
      setSpace(false)
      overlay()
    }
  })
}
