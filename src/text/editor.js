import { hit, id, matrix, values } from '../scene/index.js'
import { layerEditable } from '../scene/hierarchy.js'
import { prepareFont } from './fonts.js'
import { textGeometry } from './model.js'
import { outlineText } from './outlines.js'

export function createTextEditor({
  state: s,
  paper,
  activeLayer,
  paint,
  commit,
  notify,
  tool,
  close,
  overlay,
}) {
  let draft, box

  function frame(start, end) {
    const w = Math.abs(start.x - end.x)
    const fixed = w * s.view.s >= 8
    return {
      x: fixed ? Math.min(start.x, end.x) : start.x,
      y: fixed ? Math.min(start.y, end.y) : start.y,
      width: fixed ? Math.min(16384, Math.max(1, w)) : null,
    }
  }
  function clearPreview() {
    box?.remove()
    box = null
  }
  function preview(start, end) {
    const { x, y, width } = frame(start, end)
    if (!width) return clearPreview()
    if (!box) {
      box = document.createElement('div')
      box.className = 'text-frame'
      paper.append(box)
    }
    const scale = s.view.s
    Object.assign(box.style, {
      left: x * scale + 'px',
      top: y * scale + 'px',
      width: width * scale + 'px',
      height: s.text.size * s.text.lineHeight * scale + 'px',
    })
  }
  function place(start, end) {
    clearPreview()
    const { x, y, width } = frame(start, end)
    const item = !width && hit(s.doc, start, s.pin, false, 4 / s.view.s, true)?.i
    if (item?.text) return edit(item)
    edit(null, new DOMMatrix().translate(x, y), width)
  }

  function layout() {
    if (!draft) return
    const { field, m } = draft
    field.style.transform = new DOMMatrix().scale(s.view.s).multiply(m).toString()
    paper.dataset.textSide = m.e > s.doc.width / 2 ? 'left' : 'right'
  }

  function resize(field) {
    const { boxWidth } = s.text
    field.style.minWidth = field.value || boxWidth ? '0' : '1em'
    field.style.width = (boxWidth || 1) + 'px'
    if (!boxWidth) field.style.width = field.scrollWidth + 2 + 'px'
    field.style.height = '1px'
    field.style.height = field.scrollHeight + 1 + 'px'
    field.scrollLeft = field.scrollTop = 0
  }

  function previewFont(delay = 0) {
    const current = draft
    const { field } = current
    const { fontId, weight } = s.text
    const revision = ++current.revision
    clearTimeout(current.timer)
    current.timer = setTimeout(async () => {
      try {
        const family = await prepareFont(fontId, field.value, weight)
        if (current !== draft || revision !== current.revision) return
        field.style.fontFamily = family
        resize(field)
      } catch {
        if (current === draft && revision === current.revision && !current.saving) {
          notify('글꼴을 불러올 수 없어요. 다른 글꼴을 선택해 주세요.')
        }
      }
    }, delay)
  }

  function refresh() {
    if (!draft) return
    const { field } = draft
    const { size, weight, lineHeight, align, spacing, boxWidth } = s.text
    field.wrap = boxWidth ? 'soft' : 'off'
    Object.assign(field.style, {
      color: s.color,
      fontSize: size + 'px',
      fontWeight: weight,
      lineHeight,
      textAlign: align,
      letterSpacing: spacing + 'px',
    })
    resize(field)
    previewFont()
  }

  function edit(item, m = matrix(item), boxWidth = null) {
    if (draft) return
    const layer = item ? s.doc.layers.find((l) => l.items.includes(item)) : activeLayer()
    if (!layer || !layerEditable(layer, s.pin)) {
      notify('레이어의 잠금 또는 숨김을 해제해 주세요.')
      return
    }
    if (item) {
      const { value, ends, width, height, ...settings } = item.text
      s.text = settings
      s.color = item.fill
    } else s.text.boxWidth = boxWidth
    const field = document.createElement('textarea')
    field.id = 'text-editor'
    field.setAttribute('aria-label', '텍스트 입력')
    field.rows = 1
    field.maxLength = 1000
    field.spellcheck = false
    field.value = item?.text.value ?? ''
    draft = { doc: s.doc, layer, item, m, field, revision: 0 }
    s.editingTextId = item?.id
    tool('text')
    paper.append(field)
    refresh()
    paint()
    field.focus({ preventScroll: true })
    if (item) field.select()
    field.oninput = () => {
      resize(field)
      previewFont(150)
    }
    // Settings may replace a focused button while its pointer is still down.
    // The canvas and application actions handle their own explicit commits.
    field.onblur = (e) => {
      if (draft?.field !== field || !document.hasFocus()) return
      if (
        e.relatedTarget?.closest('#inspector, [data-action]') ||
        document.querySelector('#inspector:hover')
      )
        return
      finish()
    }
  }

  function dismiss() {
    const { field, timer } = draft
    draft = null
    clearTimeout(timer)
    field.remove()
    delete paper.dataset.textSide
    delete s.editingTextId
    s.text.boxWidth = null
  }
  function select(item) {
    s.selected = item.id
    tool('transform')
  }
  function cancel() {
    if (!draft) return
    const { item, doc } = draft
    dismiss()
    if (item && doc === s.doc) select(item)
    else {
      s.picking = false
      close()
      overlay()
    }
    paint()
  }

  // Keep the document and history untouched while fonts or outlines load.
  async function save(current) {
    const { doc, field, item, layer, m } = current
    field.readOnly = true
    try {
      let geometry
      let revision
      do {
        revision = current.revision
        const spec = { ...s.text, value: field.value }
        if (item && Object.keys(spec).every((k) => item.text[k] === spec[k])) {
          geometry = { text: item.text, d: item.d }
        } else {
          geometry = textGeometry(spec, await outlineText(spec))
        }
        if (current !== draft) return false
      } while (revision !== current.revision)
      if (
        doc !== s.doc ||
        !doc.layers.includes(layer) ||
        !layerEditable(layer, s.pin) ||
        (item && !layer.items.includes(item))
      ) {
        cancel()
        return false
      }
      const result = item || { id: id(), m: values(m) }
      if (item && (item.fill !== s.color || item.d !== geometry.d)) {
        if (item.fill !== s.color) delete item.gradient
        if (
          item.fill !== s.color ||
          item.text.value !== geometry.text.value ||
          item.d.split('M').length !== geometry.d.split('M').length
        )
          delete item.contourFills
        delete item.patches
      }
      Object.assign(result, geometry, { fill: s.color })
      if (!item) layer.items.push(result)
      dismiss()
      select(result)
      commit()
      return true
    } catch (error) {
      if (draft === current) {
        current.saving = null
        field.readOnly = false
        field.focus({ preventScroll: true })
        notify(error.message || '텍스트를 저장할 수 없어요.')
      }
      return false
    }
  }
  function finish() {
    if (!draft) return Promise.resolve(true)
    if (document.activeElement?.closest('#panel')) document.activeElement.blur()
    if (!draft.field.value.trim()) {
      cancel()
      return Promise.resolve(true)
    }
    return (draft.saving ??= save(draft))
  }

  return {
    edit,
    finish,
    cancel,
    refresh,
    layout,
    place,
    preview,
    clearPreview,
    get active() {
      return !!draft
    },
  }
}
