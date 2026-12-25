import { previewFill } from '../scene/regions.js'
import { resolveFillReference } from '../scene/fill-reference.js'
import { escape as esc } from '../shared/escape.js'

// Artwork gaps are a temporary property of the mask. A suggestion changes the
// tool setting only, never the linework, and never paints the inspected area.
export function createPaintCheck(s, { overlay, panels }) {
  const bar = document.createElement('section')
  bar.className = 'float gap-check'
  bar.setAttribute('aria-label', '채색 영역 확인')
  bar.innerHTML = `<span role="status">확인할 곳을 눌러 주세요.</span>
    <div><button class="primary" hidden></button>
    <button aria-label="영역 확인 닫기">닫기</button></div>`
  document.querySelector('#stage').append(bar)
  const status = bar.querySelector('span')
  const [apply, done] = bar.querySelectorAll('button')
  let pending, point, outline, suggestion
  function remove() {
    cancelAnimationFrame(pending)
    bar.remove()
    s.fillCheck = null
  }
  function close() {
    remove()
    overlay()
    panels()
    document.querySelector('#art').focus({ preventScroll: true })
  }
  done.onclick = close
  apply.onclick = () => {
    if (suggestion == null) return
    s.gap = suggestion
    close()
  }
  function tap(p) {
    cancelAnimationFrame(pending)
    point = p
    suggestion = null
    apply.hidden = true
    const doc = s.doc
    const destination = s.currentLayer
    const reference = resolveFillReference(doc, destination, s.fillReference, s.fillBoundary)
    const preview = (gap) => previewFill(doc, reference, destination, p, gap, s.fillStyle)
    const result = preview(s.gap)
    outline = result.d
    status.textContent = outline ? `칠할 영역 · 틈새 ${s.gap}px` : result.warning
    overlay()
    if (outline || !reference.sources.some((l) => l.items.length) || !result.open) return
    // Try common tolerances in increasing order. Yield between probes so a
    // new point or Esc can cancel a search on a large drawing.
    const candidates = [2, 4, 6, 8, 12, 16, 24, 32].filter((n) => n > s.gap)
    function check() {
      const gap = candidates.shift()
      if (!gap) {
        status.textContent = '시험한 허용치로는 영역이 닫히지 않아요. 열린 선을 이어 주세요.'
        return
      }
      status.textContent = `틈새 ${gap}px 확인 중…`
      pending = requestAnimationFrame(() => {
        const candidate = preview(gap)
        if (!candidate.d) return check()
        suggestion = gap
        outline = candidate.d
        status.textContent = '추천 허용치로 닫히는 영역이에요.'
        apply.textContent = `틈새 ${gap}px 적용`
        apply.hidden = false
        overlay()
      })
    }
    check()
  }
  function guide(px) {
    if (!point) return ''
    bar.classList.toggle('lower', point.y * s.view.s + s.view.y < 150)
    const face = outline
      ? `<path data-area-preview d="${esc(outline)}" fill="#1db788" fill-opacity=".38" fill-rule="evenodd" stroke="#007958" stroke-width="${px * 1.5}"/>`
      : ''
    return (
      face +
      `<circle cx="${point.x}" cy="${point.y}" r="${px * 5}" fill="#ef6925" stroke="white" stroke-width="${px * 2}"/>`
    )
  }
  return { tap, remove, close, guide, refresh: () => point && tap(point) }
}
