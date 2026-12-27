import { defaultFeel, strokeInput } from './feel.js'
import { createWash } from './engine.js'
import { createMedia } from './media.js'
import { createOil } from './oil.js'

// All media share one pigment surface. The engines retain their own working
// data (wet paper, relief, printing plate) until the artwork is reconstructed.
export function createStudioEngine(canvas) {
  let oil, watercolor, media, active, input
  function begin(settings, p) {
    active =
      settings.medium === 'oil'
        ? (oil ??= createOil(canvas))
        : settings.medium === 'watercolor'
          ? (watercolor ??= createWash(canvas))
          : (media ??= createMedia(canvas))
    const feel = settings.feel ? { ...defaultFeel, ...settings.feel } : defaultFeel
    input = feel.smoothing || feel.pressure !== 1 ? strokeInput(active, feel, p, settings.guided) : null
    active.begin({ ...settings, feel }, input?.first ?? p)
  }
  function end(onTile) {
    input?.finish()
    input = null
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
    move: (p) => (input ?? active)?.move(p),
    cancel() {
      input = null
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
