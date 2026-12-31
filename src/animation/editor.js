import './editor.css'
import './motion.css'
import { project } from '../scene/model.js'
import {
  AnimationHistory,
  createAnimation,
  capture,
  editCel,
  nodeMotion,
  changeLength,
  playbackFrames,
  maxFrames,
  rates,
} from './model.js'
import { animationLibrary, downloadAnimation, saveAnimation } from './library.js'
import { openMotion } from './motion.js'
import { openNodeMotion } from './node-dialog.js'
import { createOutside, drawingExtent } from './outside.js'
import { createTimeline } from './timeline.js'
import { createFrameRenderer } from '../scene/render.js'
import { layerEditable } from '../scene/hierarchy.js'
import { createGhostPainter, onionSettings, saveOnionSettings } from './onion.js'

export function openAnimation(context) {
  const session = context.animationSession
  edit(
    context,
    session?.history.movie ?? createAnimation(project()),
    session?.revision,
    session ?? { blank: true },
  )
}

function edit(context, initial, revision, session = {}) {
  const { state, input, modal, close, displayDoc, update, status, notify, drawingName, parts } = context
  const original = {
    doc: state.doc,
    tool: state.tool,
    color: state.color,
    showDividers: state.showDividers,
    sym: state.sym,
    symOrigin: state.symOrigin,
    symAngle: state.symAngle,
    rays: state.rays,
    perspective: state.perspective,
  }
  const history = session.history ?? new AnimationHistory(initial)
  const timeline = createTimeline(send, input.reflow)
  const paintThumbnail = createFrameRenderer()
  const outside = createOutside()
  const ghost = document.createElement('canvas')
  const drawGhost = createGhostPainter(ghost)
  ghost.id = 'animation-ghost'
  ghost.ariaHidden = 'true'
  document.querySelector('#art').after(ghost)
  let onion = session.onion ?? false,
    onionRange = session.onionRange ?? onionSettings(),
    lastLayer,
    pending,
    saved = session.history ? session.saved : revision || session.blank ? initial : null
  const guard = (e) => {
    if (saved !== history.movie || input.text.active || state.curve) {
      e.preventDefault()
      e.returnValue = true
    }
  }
  window.addEventListener('beforeunload', guard)

  const editor = (state.animation = {
    history,
    send,
    paintOutside: outside.paint,
    syncLayer() {
      if (state.animation === editor && lastLayer !== state.pin) refresh()
    },
    commit() {
      if (!history.set(capture(history.movie, state.doc, history.index))) return false
      persist()
      refresh()
      return true
    },
    get saved() {
      if (!revision && saved === history.movie && !pending) return 'blank'
      return saved === history.movie && !pending ? 'saved' : pending ? 'saving' : 'failed'
    },
  })
  displayDoc(history.get(), session.tool ?? 'pen', false)
  refresh()
  if (saved !== history.movie) persist()
  else status()
  input.fit()
  if (!session.history && innerHeight >= 500)
    notify('시간 칸을 고르고 그리면 그 레이어에 새 셀이 생겨요. 움직임은 재생으로 확인하세요.', true)

  function persist() {
    if (!pending) pending = flush()
    status()
    return pending
  }

  async function flush() {
    try {
      do {
        const snapshot = history.movie
        revision = await saveAnimation(snapshot, revision)
        saved = snapshot
      } while (saved !== history.movie)
    } catch {
      notify('애니메이션을 자동 저장하지 못했어요. 파일로 저장해 주세요.', true)
    } finally {
      pending = null
      status()
    }
  }
  function refresh() {
    const { movie, index } = history
    const { base, tracks, count, fps, loop, motion } = movie
    const frame = playbackFrames(movie)
    lastLayer = state.pin
    timeline.render({
      doc: state.doc,
      index,
      count,
      fps,
      loop,
      onion,
      onionRange,
      motion,
      layerId: lastLayer,
      tracks: Object.fromEntries(base.layers.map((layer, i) => [layer.id, tracks[i]])),
      movie,
      thumbnail(canvas, t) {
        const doc = frame(t)
        paintThumbnail(doc, canvas, { s: Math.min(136 / doc.width, 82 / doc.height) })
      },
    })
    drawGhost(onion && onionRange, movie, index, lastLayer)
  }
  function show(id) {
    if (parts.isOpen()) parts.close()
    input.fill.clear()
    input.sketch.clear()
    state.selected = null
    state.mode = 'move'
    state.picking = false
    state.doc = history.get()
    if (id) state.pin = id
    update()
    refresh()
  }
  function change(movie, index) {
    if (!history.set(movie, index)) return
    show()
    persist()
  }
  async function send(action, value) {
    if (state.animation !== editor || modal.open || input.isDragging()) return
    if (state.curve) input.curve.finish()
    if (input.text.active && !(await input.text.finish())) return
    if (state.animation !== editor) return
    input.cancelFinger()
    if (state.panel && state.panel !== 'tool' && state.panel !== 'layers') close()
    const { movie, index } = history
    const { count, motion, base, fps, loop, audio } = movie
    const layerId = state.pin
    const row = base.layers.findIndex((l) => l.id === layerId)
    const track = movie.tracks[row]
    switch (action) {
      case 'library':
      case 'list':
      case 'import':
        if (pending) await pending
        if (state.animation !== editor || modal.open) return
        animationLibrary(context, original.doc, action, async (next, rev) => {
          if (state.animation !== editor || next.base.docId === history.movie.base.docId) return
          if (await send('close')) {
            context.animationSession = null
            edit(context, next, rev)
          }
        })
        return
      case 'close':
        if (pending) await pending
        if (state.animation !== editor || modal.open || input.isDragging()) return
        if (
          saved !== history.movie &&
          !confirm('자동 저장되지 않은 변경이 있습니다. 파일로 저장하지 않고 나갈까요?')
        )
          return
        context.animationSession = { history, revision, onion, onionRange, tool: state.tool, saved }
        window.removeEventListener('beforeunload', guard)
        close()
        state.animation = null
        ghost.remove()
        outside.remove()
        timeline.destroy()
        displayDoc(original.doc, original.tool, false)
        Object.assign(state, original)
        update()
        notify('')
        return true
      case 'save':
        try {
          downloadAnimation(movie)
          notify('애니메이션 파일에는 작업용 사진과 추가한 음원도 포함돼요.', true)
        } catch {
          notify('파일을 만들지 못했어요. 저장 공간을 확인하세요.')
        }
        return
      case 'rename':
        return drawingName(base.name, (name) => {
          modal.close()
          change({ ...movie, base: { ...base, name } })
        })
      case 'undo':
      case 'redo':
        if (history.step(action === 'undo' ? -1 : 1)) {
          show()
          persist()
        }
        return
      case 'seek':
      case 'layer': {
        const t = action === 'seek' ? value : value.index
        if (!Number.isInteger(t) || t < 0 || t >= count) return
        history.index = t
        show(action === 'layer' ? value.id : layerId)
        return
      }
      case 'onion':
        onion = !onion
        return refresh()
      case 'onionRange':
        onionRange = { ...onionRange, ...value }
        saveOnionSettings(onionRange)
        onion = true
        return refresh()
      case 'outside':
        context.tool('transform')
        input.fitPoints(drawingExtent(state.doc))
        return notify('화면 밖의 흐린 그림도 선택하고 옮길 수 있어요.')
      case 'loop':
        return change({ ...movie, loop: !loop })
      case 'fps':
        if (rates.includes(value)) change({ ...movie, fps: value })
        return
      case 'count':
        if (
          value < count &&
          !confirm('뒤쪽 프레임의 그림과 모션 키를 지우고 ' + value + '프레임으로 줄일까요?')
        )
          return refresh()
        return change(
          changeLength(movie, Math.min(count, value), value - count),
          Math.min(index, value - 1),
        )
      case 'insert':
        if (count === maxFrames) return notify('최대 600프레임까지 만들 수 있어요.')
        return change(changeLength(movie, index + 1, 1), index + 1)
      case 'delete':
        if (count === 1) return
        return change(changeLength(movie, index, -1), Math.min(index, count - 2))
      case 'clear':
      case 'duplicate':
      case 'blank': {
        if (!layerEditable(state.currentLayer)) return notify('레이어를 표시하고 잠금을 해제하세요.')
        const advance =
          action === 'duplicate' || (action === 'blank' && track.some((c) => c.index === index))
        const t = index + Number(advance)
        if (t >= maxFrames) return notify('최대 600프레임까지 만들 수 있어요.')
        if (advance && track.some((c) => c.index === t) && !confirm('다음 칸에 있는 그림을 교체할까요?'))
          return
        return change(editCel(movie, row, t, action), t)
      }
      case 'nodes':
        if (!layerEditable(state.currentLayer)) return notify('레이어를 표시하고 잠금을 해제하세요.')
        return openNodeMotion(context, track, index, fps, (from, to, mode, copy, entrance) => {
          const next = nodeMotion(movie, row, from, to, mode, entrance)
          if (next === movie) return
          change(next, copy ? to : index)
        })
      case 'motion':
        return openMotion({
          doc: history.get(),
          motion,
          index,
          count,
          layerId,
          notify,
          save: (next) => change({ ...movie, motion: next }),
        })
      case 'play':
      case 'export':
        try {
          const { openOutput } = await import('./output.js')
          if (state.animation !== editor || movie !== history.movie || modal.open) return
          await openOutput({
            frameAt: playbackFrames(movie),
            tracks: movie.tracks,
            count,
            fps,
            name: base.name,
            loop,
            index,
            notify,
            audio,
            mode: action,
            saveAudio: (audio) => change({ ...history.movie, audio }),
          })
        } catch (error) {
          console.error(error)
          notify('재생 화면을 열지 못했어요.')
        }
    }
  }
}
