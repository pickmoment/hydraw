import { icon } from './icons.js'
import { notify } from './dom.js'

// Keep Chrome's one-use prompt across menu renders, even if it arrives during startup.
export function createInstallButton() {
  if (
    !document.querySelector('link[rel="manifest"]') ||
    matchMedia('(display-mode: standalone)').matches
  )
    return

  const button = document.createElement('button')
  button.className = 'action'
  button.innerHTML = icon('MonitorDown', 18) + 'Hydraw 앱 설치'
  button.hidden = true

  let prompt
  function clear() {
    prompt = null
    button.hidden = true
  }
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    prompt = event
    button.hidden = false
  })
  window.addEventListener('appinstalled', clear)
  button.onclick = async () => {
    const request = prompt
    if (!request) return
    clear()
    try {
      await request.prompt()
    } catch {
      notify('설치 창을 열지 못했어요. Chrome 메뉴에서 앱 설치를 선택하세요.')
    }
  }
  return button
}
