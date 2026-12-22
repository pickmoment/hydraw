import * as icons from './icon-set.js'
export const icon = (name, s = 20) =>
  `<svg class="i" width="${s}" height="${s}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">${icons[
    name
  ]
    .map(
      ([tag, a]) =>
        `<${tag} ${Object.entries(a)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ')}/>`,
    )
    .join('')}</svg>`
const art = {
  blob: '<path fill="#b6a1ff" d="M9 21C4 8 20 1 26 12C29 17 39 11 39 25C40 36 31 38 23 35C9 43-2 31 9 21Z"/><path d="M12 17Q12 13 17 12" stroke="white" stroke-width="3"/><circle cx="34" cy="7" r="3" fill="#b6a1ff"/>',
  pen: '<g transform="rotate(40 22 22)"><path d="M15 9Q15 3 21 3H23Q29 3 29 9V29L22 41L15 29Z" fill="#ffce60"/><path d="M15 10V8Q15 3 21 3H23Q29 3 29 8V10Z" fill="#ff939f"/><path d="M15 10H29V14H15Z" fill="#fff"/><path d="M15 29H29L22 41Z" fill="#ffe3c9"/><path d="M19.5 36H24.5L22 41Z" fill="#283049"/><path d="M20 17V26" stroke="#fff1b4" stroke-width="2.5"/></g>',
  fill: '<path d="M5 24L21 8L36 23L21 38Q18 41 15 38L5 28Q3 26 5 24Z" fill="#7dddc3"/><path d="M7 22L21 8L35 22Z" fill="#fff"/><path d="M21 21L9 9Q5 5 10 3Q14 2 20 9"/><circle cx="21" cy="21" r="2" fill="#fff"/><path d="M36 26Q26 39 36 40Q46 39 36 26Z" fill="#73c7f4"/>',
  transform:
    '<path d="M8 8H35V35H8Z" stroke-dasharray="3.5 4" stroke-width="2"/><path d="M18 17L39 26L30 29L26 38Z" fill="#81bdff"/><path d="M5 5H12V12H5ZM32 5H39V12H32ZM5 32H12V39H5Z" fill="#fff"/>',
  eraser:
    '<path d="M5 25L24 6Q27 3 30 6L39 15Q42 18 39 21L22 38H15L5 29Q3 27 5 25Z" fill="#ffa0af"/><path d="M5 25L13 17L28 32L22 38H15L5 29Q3 27 5 25Z" fill="#f5f6ff"/><path d="M15 38H40"/><path d="M21 15L27 9" stroke="white" stroke-width="2.8"/>',
}
export const toolArt = (t) =>
  `<svg viewBox="0 0 44 44" fill="none" stroke="#293147" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.5" aria-hidden="true">${art[t]}</svg>`
