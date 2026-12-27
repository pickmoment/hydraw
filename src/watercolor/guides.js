import { bitmap } from '../scene/canvas.js'
import { layerVisible } from '../scene/hierarchy.js'
import { traceFill } from '../geometry/fill.js'
import { gapBridges } from '../geometry/gaps.js'
import { nearestDivider } from '../geometry/divider-snap.js'
import { guideAssist } from '../geometry/divider-section.js'

// The overlay and the brush share one set of virtual joins. Never write them
// into a layer, including when a gap spans two different visible layers.
let boundary
export function studioBoundary(layers, gap, paper) {
  const paths = layers.filter((l) => layerVisible(l) && l.dividers?.length).flatMap((l) => l.dividers)
  const same = boundary?.paths.length === paths.length && paths.every((d, i) => d === boundary.paths[i])
  const { width, height } = paper ?? {}
  if (same && boundary.gap === gap && boundary.width === width && boundary.height === height)
    return boundary
  const source = same ? boundary.paths : paths
  const joins = Array.from(gapBridges(source, gap, undefined, paper), (g) => g.bridge)
  boundary = { paths: source, gap, width, height, joins, dividers: source.concat(joins) }
  return boundary
}

// Tape is a removable studio aid. Keep it on the paper, outside of the
// artwork and its PNG/SVG/export history. Undoing paint keeps the tape down.
export function studioGuides(state, paper, notify) {
  const cover = document.createElement('canvas')
  cover.id = 'studio-tape'
  cover.setAttribute('aria-hidden', 'true')
  paper.append(cover)
  const ctx = cover.getContext('2d')
  const sheets = new Map()
  let strips = [],
    docKey,
    cached
  function update() {
    const { doc, tool } = state
    if (tool === 'wash' && state.wash.guide !== 'line') state.traceHit = null
    const key = doc.docId + ':' + doc.width + 'x' + doc.height
    if (key !== docKey) {
      docKey = key
      strips = sheets.get(key) ?? []
      draw()
    }
    cover.hidden = tool !== 'wash' || !strips.length
  }
  function draw(draft) {
    cached = null
    if (!strips.length && !draft) {
      cover.width = cover.height = 1
      cover.hidden = true
      sheets.delete(docKey)
      return
    }
    if (strips.length) sheets.set(docKey, strips)
    cover.hidden = false
    const { width, height } = state.doc
    if (cover.width !== width || cover.height !== height) {
      cover.width = width
      cover.height = height
    }
    ctx.clearRect(0, 0, width, height)
    for (const s of draft ? [...strips, draft] : strips) {
      const rect = shape(s)
      ctx.fillStyle = '#edc66b88'
      ctx.strokeStyle = '#94601bc4'
      ctx.setLineDash([6, 4])
      ctx.lineWidth = 1
      ctx.fill(rect)
      ctx.stroke(rect)
    }
  }
  function shape({ a, b, size }) {
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const rect = new Path2D(),
      result = new Path2D()
    rect.rect(-size / 2, -size / 2, length + size, size)
    result.addPath(
      rect,
      new DOMMatrix().translate(a.x, a.y).rotate((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI),
    )
    return result
  }
  function begin(p) {
    const peel = state.wash.tip === 'peel'
    const drag = { t: 'wash', tape: { a: p, b: p, size: state.wash.size }, peel }
    if (!peel) draw(drag.tape)
    return drag
  }
  function move(drag, p) {
    drag.tape.b = p
    if (!drag.peel) draw(drag.tape)
  }
  function finish(drag, p) {
    if (drag.peel) {
      const index = strips.findLastIndex((strip) => ctx.isPointInPath(shape(strip), p.x, p.y))
      if (index < 0) return notify('떼어 낼 테이프를 눌러 주세요.')
      strips.splice(index, 1)
    } else {
      drag.tape.b = p
      strips.push(drag.tape)
    }
    draw()
  }
  function clear() {
    strips.length = 0
    draw()
    notify('테이프를 모두 뗐어요.')
  }
  function prepare(p) {
    const { doc, wash, view } = state
    const { width, height } = doc
    let assist, area
    if (wash.guide !== 'free' && state.showDividers) {
      const layers = doc.layers.filter((l) => layerVisible(l) && l.dividers?.length)
      if (!layers.length) {
        notify('보이는 밑그림이 없어요. 밑그림을 추가하거나 자유로 바꿔 주세요.')
        return null
      }
      if (wash.guide === 'line') {
        let distance = 24 / view.s
        for (const l of layers) {
          const hit = nearestDivider(l.dividers, p, distance)
          if (!hit) continue
          distance = hit.distance
          assist = guideAssist(l.dividers, hit.index, view.s, wash.guideStrength)
        }
        if (!assist) {
          notify('따라 그릴 밑그림 선 가까이에서 시작하세요.')
          return null
        }
      } else {
        const { dividers } = studioBoundary(layers, wash.guideGap, doc)
        area = traceFill({ width, height, dividers }, p.x, p.y)?.d
        if (!area) {
          notify('영역 안쪽에서 시작하세요. 선이 끊겼다면 틈새 허용치를 높이거나 밑그림을 이어 주세요.')
          return null
        }
      }
    }
    if (!area && !strips.length) return { assist }
    const bleed = area ? 12 * (1 - wash.guideGuard) : 0
    if (!cached || cached.area !== area || cached.bleed !== bleed) {
      const buffer = bitmap(1, doc)
      const g = buffer.getContext('2d', { willReadFrequently: true })
      if (area) {
        const path = new Path2D(area)
        g.fillRect(0, 0, width, height)
        g.globalCompositeOperation = 'destination-out'
        g.fill(path, 'evenodd')
        // Successively narrower strokes remove equal amounts of protection.
        // Only the outer fringe fades, leaving the selected cell at full strength.
        if (bleed) {
          g.lineJoin = 'round'
          const steps = Math.ceil(bleed)
          for (let i = steps; i > 0; i--) {
            g.lineWidth = (2 * bleed * i) / steps
            g.globalAlpha = 1 / (i + 1)
            g.stroke(path)
          }
          g.globalAlpha = 1
        }
        g.globalCompositeOperation = 'source-over'
      }
      // Tape goes on last and always blocks the brush.
      for (const strip of strips) g.fill(shape(strip))
      const pixels = g.getImageData(0, 0, width, height).data
      const blocked = new Uint8Array(width * height)
      for (let i = 0; i < blocked.length; i++) {
        const alpha = pixels[4 * i + 3]
        blocked[i] = bleed ? alpha : alpha >= 128 ? 255 : 0
      }
      cached = { area, bleed, mask: (x, y) => blocked[Math.floor(x) + Math.floor(y) * width] / 255 }
    }
    return { assist, mask: cached.mask }
  }
  return { update, begin, move, finish, clear, cancel: () => draw(), prepare }
}
