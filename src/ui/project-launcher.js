import { icon } from './icons.js'

// The studio reuses its dialog. Comics own a separate one for returning from the editor.
export function projectLauncher(
  show,
  { name, symbol, className, open, setup, actions, examples, library, more = '' },
) {
  const el = show(
    name + ' 시작하기',
    `<div class="project-launcher ${className}" data-view="create">
      <div class="segment launcher-switch" role="group" aria-label="작업 선택">
        <button class="active" aria-pressed="true" data-view="create">새로 만들기</button>
        <button aria-pressed="false" data-view="resume">이어 하기</button>
      </div>
      <section class="launcher-create" aria-label="새로 만들기">
        <h3>새로 만들기</h3>
        <div class="launcher-setup stack">${setup}</div>
        <div class="launcher-actions">${actions}</div>
        <h3>예제로 시작</h3>
        <div class="launcher-examples">${examples}</div>
      </section>
      <section class="launcher-resume" aria-label="이어 하기">
        <div class="line"><h3>이어 하기</h3>${more}</div>
        ${library}
      </section>
      <p role="alert"></p>
    </div>`,
  )
  const header = el.firstElementChild
  header.className = 'heading launcher-heading'
  header.querySelector('h2').insertAdjacentHTML('afterbegin', icon(symbol, 20))
  header
    .querySelector('button')
    .insertAdjacentHTML(
      'beforebegin',
      `<button class="launcher-open" ${open}>${icon('FolderOpen', 17)}프로젝트 열기</button>`,
    )
  const root = el.querySelector('.project-launcher')
  const buttons = root.querySelectorAll('.launcher-switch button')
  for (const button of buttons) {
    button.onclick = () => {
      root.dataset.view = button.dataset.view
      for (const item of buttons) {
        item.classList.toggle('active', item === button)
        item.setAttribute('aria-pressed', item === button)
      }
      el.scrollTop = 0
    }
  }
  el.scrollTop = 0
  return el
}

export function exampleCard(attributes, title, detail) {
  return `<button class="example-card" ${attributes}>
    <span class="size-preview"><canvas aria-hidden="true"></canvas></span>
    <span><strong>${title}</strong><small>${detail}</small></span>
    ${icon('ChevronRight', 16)}
  </button>`
}

export function emptyLibrary() {
  return `<div class="launcher-empty">${icon('Library', 26)}
    <strong>아직 저장된 작품이 없어요</strong>
    <small>작품을 만들면 이 브라우저에서<br>이어서 작업할 수 있어요.</small></div>`
}
