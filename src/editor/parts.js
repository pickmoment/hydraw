import { createPartLibrary } from '../ui/sketches.js'
import { layerEditable } from '../scene/hierarchy.js'
import { selectDividers } from '../scene/selection.js'
import { appendGuides, removeGuides, regroup } from '../scene/part-groups.js'
import {
  attachmentSites,
  guideBounds,
  layoutPart,
  materializePart,
  flipGuides,
  combineGuides,
} from './part-layout.js'
import { escape as esc } from '../shared/escape.js'

export function setupParts(context) {
  const { state: s, input, tool, notify, panels, commit, toggleSketch, modal, close } = context
  const art = document.querySelector('#art')
  let active, cache
  function cancel() {
    active = null
    cache = null
    s.partPreview = ''
    input.overlay()
  }
  function editable() {
    if (layerEditable(s.currentLayer)) return true
    notify('부품을 넣으려면 현재 레이어를 표시하고 잠금을 해제하세요.')
    return false
  }
  function arm(part, options) {
    if (s.tool !== 'transform' || s.hand || s.picking) tool('transform')
    const changed = active?.part !== part
    cancel()
    active = { part, options }
    if (changed) art.focus({ preventScroll: true })
  }
  function layout(part, options, p, target) {
    const layer = s.currentLayer
    if (
      cache?.dividers !== layer.dividers ||
      cache?.parts !== layer.parts ||
      cache?.part !== part ||
      cache?.pair !== options.pair
    )
      cache = {
        dividers: layer.dividers,
        parts: layer.parts,
        part,
        pair: options.pair,
        sites: attachmentSites(layer, part.slot, options.pair),
      }
    return layoutPart(part, options, s.doc, p, cache.sites, s.view.s, target)
  }
  const inside = (p) => p && p.x >= 0 && p.y >= 0 && p.x <= s.doc.width && p.y <= s.doc.height
  function preview(p, selection = active) {
    let html = ''
    if (selection && inside(p) && layerEditable(s.currentLayer)) {
      const { part, options } = selection
      const { match, matrices } = layout(part, options, p)
      html =
        '<g data-part-preview fill="none" stroke="' +
        (match ? '#009575' : '#5254e6') +
        '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        matrices
          .map(
            (m) =>
              '<path vector-effect="non-scaling-stroke" transform="matrix(' +
              m.values.join(' ') +
              ')" d="' +
              esc(part.dividers.join(' ')) +
              '"/>',
          )
          .join('') +
        (match
          ? '<circle cx="' +
            match.x +
            '" cy="' +
            match.y +
            '" r="' +
            5 / s.view.s +
            '" stroke-width="' +
            2 / s.view.s +
            '" fill="white"/>'
          : '') +
        '</g>'
    }
    if (s.partPreview !== html) {
      s.partPreview = html
      input.overlay()
    }
  }
  function finish(indices) {
    selectDividers(s, indices)
    commit()
    panels()
    art.focus({ preventScroll: true })
  }
  function insert(part, options, p, replace = false) {
    if (input.isDragging() || !editable()) return false
    const layer = s.currentLayer
    const indices = s.dividerSelection.map((i) => i.index)
    if (replace && !indices.length) return false
    const target = replace ? guideBounds(layer, indices) : null
    if (!target && !inside(p)) return false
    const placed = materializePart(part, layout(part, options, target?.center ?? p, target))
    if (!placed.dividers.length || placed.dividers.some((d) => !d || /NaN|Infinity/.test(d))) {
      notify('이 부품의 크기를 확인해 주세요.')
      return false
    }
    if (s.tool !== 'transform') tool('transform')
    if (!s.showDividers) toggleSketch()
    if (replace) removeGuides(layer, indices)
    s.partPreview = ''
    active = options.repeat && !replace ? { part, options } : null
    finish(appendGuides(layer, placed.dividers, placed.parts))
    library.placed(part)
    if (replace) library.cancel()
    return true
  }
  const library = createPartLibrary(context, {
    arm,
    cancel,
    dragPreview(part, options, clientX, clientY) {
      if (
        !part ||
        document.elementFromPoint(clientX, clientY) !== art ||
        !layerEditable(s.currentLayer)
      ) {
        preview(null)
        return false
      }
      preview(input.coords({ clientX, clientY }), { part, options })
      return true
    },
    drop(part, options, clientX, clientY) {
      if (document.elementFromPoint(clientX, clientY) !== art) return false
      return insert(part, options, input.coords({ clientX, clientY }))
    },
    replace: (part, options) => insert(part, options, null, true),
  })
  function edit(action) {
    const layer = s.currentLayer
    const indices = s.dividerSelection.map((i) => i.index)
    if (!indices.length || !editable()) return
    if (action === 'group' || action === 'ungroup') regroup(layer, indices, action === 'group')
    else if (action === 'x' || action === 'y') flipGuides(layer, indices, action)
    else if (action === 'trim' || action === 'union') {
      let next
      try {
        next = combineGuides(layer, indices, action === 'trim')
      } catch {
        return notify('선이 복잡해 겹친 부분을 정리하지 못했어요.')
      }
      if (!next)
        return notify(
          action === 'trim'
            ? '선택한 닫힌 윤곽 안에 다른 밑그림 선이 없어요.'
            : '합칠 수 있는 닫힌 윤곽을 두 개 이상 선택하세요.',
        )
      return finish(next)
    } else return
    finish(indices)
  }
  return {
    ...library,
    edit,
    preview,
    open() {
      modal.close()
      close()
      tool('transform')
      library.open()
    },
    get armed() {
      return !!active
    },
    place(p) {
      if (active) insert(active.part, active.options, p)
    },
  }
}
