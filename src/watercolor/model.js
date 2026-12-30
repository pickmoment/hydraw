import { defaultFeel, strokeInput, taperProfile } from './feel.js'
import { createWash } from './engine.js'
import { createMedia } from './media.js'
import { createOil } from './oil.js'
import { followingBrush, nibShape } from './nib.js'

// All media share one pigment surface. The engines retain their own working
// data (wet paper, relief, printing plate) until the artwork is reconstructed.
export function createStudioEngine(canvas) {
  let oil, watercolor, media, active, input, follower, draft
  function start(stroke, first) {
    follower = stroke.followDirection && nibShape(stroke) ? followingBrush(active, stroke) : null
    if (follower) follower.begin(first)
    else active.begin(stroke, first)
  }
  function draw(point) {
    if (draft) {
      const last = draft.points.at(-1)
      const distance = Math.hypot(point.x - last.x, point.y - last.y)
      if (!distance) return
      draft.length += distance
      draft.points.push(point)
      // A long stroke with only a start taper already has its final shape.
      if (!draft.stroke.feel.taperEnd && draft.length * 0.45 >= draft.stroke.size * 2) draft = null
    }
    ;(follower ?? active)?.move(point)
  }
  function begin(settings, p) {
    active =
      settings.medium === 'oil'
        ? (oil ??= createOil(canvas))
        : settings.medium === 'watercolor'
          ? (watercolor ??= createWash(canvas))
          : (media ??= createMedia(canvas))
    const feel = settings.feel ? { ...defaultFeel, ...settings.feel } : defaultFeel
    const stroke = { ...settings, feel }
    input =
      feel.smoothing || feel.pressure !== 1
        ? strokeInput({ move: draw }, feel, p, settings.guided)
        : null
    const first = input?.first ?? p
    draft = null
    if (stroke.tip !== 'stamp' && (feel.taperStart || feel.taperEnd)) {
      draft = { stroke, points: [first], length: 0 }
      if (feel.taperStart) stroke.taper = taperProfile(stroke)
    }
    start(stroke, first)
  }
  function end(onTile) {
    input?.finish()
    // Only release tells us which end to narrow. Roll back the preview
    // before replaying filtered samples with the same pigment seed and mask.
    if (draft && (draft.length || draft.stroke.feel.taperStart)) {
      const { stroke, length, points } = draft
      active.cancel()
      stroke.taper = length ? taperProfile(stroke, length) : null
      start(stroke, points[0])
      for (let i = 1; i < points.length; i++) (follower ?? active).move(points[i])
    }
    follower?.finish()
    input = follower = draft = null
    const load = active.end((x, y) => {
      if (oil && active !== oil) oil.clearRegion(x, y, 64, 64, true)
      onTile?.(x, y)
    })
    active = null
    return load
  }
  return {
    begin,
    end,
    move: (p) => (input ? input.move(p) : draw(p)),
    get direction() {
      return follower?.direction
    },
    cancel() {
      input = follower = draft = null
      active?.cancel()
      active = null
    },
    dry() {
      oil?.dry()
      watercolor?.dry()
      media?.dry()
    },
    relight: (angle, onTile) => oil?.relight(angle, onTile),
    saveTile: (...args) => oil?.saveTile(...args),
    restoreTile(...args) {
      ;(oil ??= createOil(canvas)).restoreTile(...args)
    },
  }
}
