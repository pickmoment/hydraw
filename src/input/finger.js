import { point } from './coordinates.js'
import { setBrushCursor } from './brush-cursor.js'

// The button captures its own pointer. Only contacts on the workspace
// participate in viewport gestures, regardless of which finger lands first.
export function createFingerInput({
  state,
  stage,
  viewportCoords,
  begin,
  finish,
  cancel,
  available,
  onAim,
}) {
  const button = stage.querySelector('#finger-draw')
  const tip = stage.querySelector('#finger-tip')
  let aim,
    hold,
    started = false
  let dx, dy, top

  const enabled = () => state.hasTouch && state.finger.enabled && available()

  function update() {
    const visible = enabled()
    if (button.hidden === visible) button.hidden = !visible
    if (!visible) return
    if (button.dataset.side !== state.finger.side) button.dataset.side = state.finger.side
    const label = state.tool === 'transform' ? '선택' : state.tool === 'text' ? '배치' : '그리기'
    if (button.textContent !== label) button.textContent = label
  }
  function prepareTip() {
    const { angle, distance } = state.finger
    const radians = (angle * Math.PI) / 180
    dx = Math.sin(radians) * distance
    dy = -Math.cos(radians) * distance
    top = stage.offsetTop
    const diameter =
      state.tool === 'wash'
        ? state.wash.size
        : state.tool === 'touch'
          ? state.touchSize
          : state.tool === 'eraser' && state.eraseMode === 'stroke'
            ? state.eraser
            : 0
    tip.classList.toggle('brush', !!diameter)
    if (diameter) setBrushCursor(tip, state, diameter * state.view.s)
  }

  const aiming = (e) => !!aim && e.pointerId === aim.pointerId
  // Offset before the viewport transform, including every coalesced pen sample.
  function position(e) {
    return aiming(e) ? { clientX: e.clientX + dx, clientY: e.clientY + dy } : e
  }
  const coords = (e) => viewportCoords(position(e))

  function track(e) {
    if (!aim) prepareTip()
    aim = e
    const screen = position(e)
    if (tip.hidden) tip.hidden = false
    tip.style.transform = `translate(${screen.clientX}px, ${screen.clientY}px)`
    const p = viewportCoords(screen)
    const inside =
      p.x >= 0 &&
      p.y >= 0 &&
      p.x < state.doc.width &&
      p.y < state.doc.height &&
      screen.clientX >= 0 &&
      screen.clientX < state.view.right &&
      screen.clientY >= top &&
      screen.clientY < innerHeight
    tip.classList.toggle('outside', !inside)
    if (hold && !started && inside) {
      started = true
      tip.classList.add('drawing')
      // The later contact sets the stroke clock. The aim always supplies its position.
      const start = e.timeStamp > hold.timeStamp ? e : hold
      begin(start, { p, start: point(e), time: start.timeStamp })
    }
    onAim(e, screen, p, inside, started)
    return p
  }

  function releaseAim() {
    aim = null
    tip.hidden = true
    tip.classList.remove('drawing')
    started = false
  }
  function reset() {
    releaseAim()
    hold = null
    button.setAttribute('aria-pressed', 'false')
  }
  button.addEventListener('contextmenu', (e) => e.preventDefault())
  button.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || hold || !enabled()) return
    e.preventDefault()
    button.setPointerCapture(e.pointerId)
    hold = e
    button.setAttribute('aria-pressed', 'true')
    if (aim) track(aim)
  })
  function releaseButton(e) {
    if (hold?.pointerId !== e.pointerId) return
    if (e.type !== 'pointerup') return cancel()
    hold = null
    button.setAttribute('aria-pressed', 'false')
    if (started) finish(aim)
    started = false
    tip.classList.remove('drawing')
    if (aim) track(aim)
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    button.addEventListener(event, releaseButton)

  return {
    update,
    aiming,
    coords,
    track,
    releaseAim,
    reset,
    enabled,
    get active() {
      return !!(aim || hold)
    },
  }
}
