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
  let active,
    dirty = true,
    scroll = true
  function sync(size) {
    if (dirty || active !== s.index) {
      observer.disconnect()
      const slots = book.pages.map((page, i) => {
        const el = document.createElement('div')
        el.className = 'toon-scene'
        el.dataset.scene = i
        el.style.aspectRatio = book.width + '/' + page.height
        if (i === s.index) el.append(sheet)
        else {
          el.setAttribute('role', 'button')
          el.tabIndex = 0
          el.setAttribute('aria-label', i + 1 + '장면 편집')
          el.onclick = () => api.browse(i, true)
          el.onkeydown = (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              el.click()
            }
          }
          observer.observe(el)
        }
        return el
      })
      reel.replaceChildren(...slots)
      active = s.index
      dirty = false
    }
    reel.style.width = book.width * size + 'px'
    for (let i = 0; i < book.pages.length - 1; i++)
      reel.children[i].style.marginBottom = book.pages[i].gap * size + 'px'
    if (scroll) {
      reel.children[s.index].scrollIntoView({ block: 'start', inline: 'nearest' })
      scroll = false
    }
  }
  return {
    sync,
    update(reveal = false) {
      dirty = true
      scroll = reveal
    },
    close() {
      observer.disconnect()
    },
  }
}
