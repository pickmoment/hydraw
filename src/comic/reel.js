// The selected scene owns the editing canvases. Other visible scenes are
// inexpensive previews, released when they leave the scroll viewport.
export function createReel(stage, sheet, s, api) {
  const { book } = s
  const reel = document.createElement('div')
  reel.className = 'toon-reel'
  stage.append(reel)
  const preview = (slot) => {
    if (slot.contains(sheet) || !slot.isConnected) return
    const scale = Math.min(1, 840 / book.width)
    slot.replaceChildren(api.renderPage(+slot.dataset.scene, scale))
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (target.contains(sheet)) continue
        if (isIntersecting) preview(target)
        else target.replaceChildren()
      }
    },
    { root: stage, rootMargin: '300px 0px' },
  )
  function enablePreview(slot) {
    const i = +slot.dataset.scene
    slot.setAttribute('role', 'button')
    slot.tabIndex = 0
    slot.setAttribute('aria-label', i + 1 + '장면 편집')
    slot.onclick = () => api.browse(i, true)
    slot.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        slot.click()
      }
    }
    observer.observe(slot)
  }
  let active,
    lastSize,
    lastGap,
    dirty = true,
    scroll = true
  function sync(size) {
    if (dirty) {
      observer.disconnect()
      const slots = book.pages.map((page, i) => {
        const el = document.createElement('div')
        el.className = 'toon-scene'
        el.dataset.scene = i
        el.style.aspectRatio = book.width + '/' + page.height
        if (i === s.index) el.append(sheet)
        else enablePreview(el)
        return el
      })
      reel.replaceChildren(...slots)
    } else if (active !== s.index) {
      const next = reel.children[s.index]
      observer.unobserve(next)
      next.removeAttribute('role')
      next.removeAttribute('tabindex')
      next.removeAttribute('aria-label')
      next.onclick = next.onkeydown = null
      next.replaceChildren(sheet)
      enablePreview(reel.children[active])
    }
    if (dirty || size !== lastSize) {
      reel.style.width = book.width * size + 'px'
      for (let i = 0; i < book.pages.length - 1; i++)
        reel.children[i].style.marginBottom = book.pages[i].gap * size + 'px'
    } else if (active === s.index && lastGap !== s.page.gap && active < book.pages.length - 1) {
      reel.children[active].style.marginBottom = s.page.gap * size + 'px'
    }
    active = s.index
    lastSize = size
    lastGap = s.page.gap
    dirty = false
    if (scroll) {
      reel.children[s.index].scrollIntoView({ block: 'start', inline: 'nearest' })
      scroll = false
    }
  }
  return {
    sync,
    update({ reveal = false, rebuild = true } = {}) {
      dirty ||= rebuild
      scroll = reveal
    },
    close() {
      observer.disconnect()
    },
  }
}
