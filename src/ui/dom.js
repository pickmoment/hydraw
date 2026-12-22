import { icon } from './icons.js'
export const $ = (s) => document.querySelector(s)
export function notify(text) {
  const t = $('#toast')
  t.textContent = text
  t.classList.add('show')
  clearTimeout(t.timer)
  t.timer = setTimeout(() => t.classList.remove('show'), 2400)
}

export const btn = (action, ico, title, cls = '', size = 20) =>
  `<button data-action="${action}" title="${title}" aria-label="${title}" class="${cls}">${icon(ico, size)}</button>`
