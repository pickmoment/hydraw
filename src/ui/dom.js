import { icon } from './icons.js'
export const $ = (s) => document.querySelector(s)
export function notify(text, hint = false) {
  const t = $('#toast')
  clearTimeout(t.timer)
  t.classList.toggle('hint', hint)
  if (!text) return t.classList.remove('show')
  t.textContent = text
  t.classList.add('show')
  t.timer = setTimeout(() => t.classList.remove('show', 'hint'), hint ? 5500 : 2400)
}

const seen = new Set()
export function hintOnce(id, text) {
  if (seen.has(id) || $('#toast.show:not(.hint)') || !$('#save-alert').hidden) return
  const key = 'hydraw-hint-' + id
  seen.add(id)
  try {
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, '1')
  } catch {
    // The session still remembers the tip if storage is unavailable.
  }
  notify(text, true)
}
function dismissHint() {
  if ($('#toast.hint')) notify('')
}
document.addEventListener('pointerdown', dismissHint, true)
document.addEventListener('keydown', dismissHint, true)

export const btn = (action, ico, title, cls = '', size = 20) =>
  `<button data-action="${action}" title="${title}" aria-label="${title}" class="${cls}">${icon(ico, size)}</button>`
