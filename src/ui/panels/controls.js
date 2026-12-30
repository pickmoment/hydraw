import { icon } from '../icons.js'
import { escape as esc } from '../../shared/escape.js'

// Each render gets fresh handler lists matching the newly generated data-* indices.
export function createControls(panel, reopen) {
  const $ = (q) => panel.querySelector(q)
  const commands = [],
    inputs = []
  const previews = []
  const preview = (draw, width, height) => {
    const index = previews.push(draw) - 1
    return `<canvas aria-hidden="true" width="${width}" height="${height}" data-preview="${index}"></canvas>`
  }
  function cmd(label, fn, cls = '', title = '', disabled = false, pressed, focusKey) {
    const index = commands.push(fn) - 1
    const toggle = pressed === undefined ? '' : `aria-pressed="${pressed}"`
    const key = focusKey ? `data-focus-key="${esc(focusKey)}"` : ''
    return `<button class="${cls}" data-cmd="${index}" ${key} ${toggle} ${title ? 'title="' + title + '" aria-label="' + title + '"' : ''} ${disabled ? 'disabled' : ''}>${label}</button>`
  }
  function range(name, value, fn, min = 0, max = 100, unit = '%', end = () => {}, mixed = false) {
    value = Math.max(min, Math.min(max, Math.round(value)))
    const index = inputs.push({ fn, end, value, mixed }) - 1
    const limits = `value="${value}" min="${min}" max="${max}"`
    return `<div class="range-control">
      <h3>${name}</h3>
      <input type="range" aria-label="${name}" data-range="${index}" ${limits} style="--p:${((value - min) / (max - min)) * 100}%">
      <label class="range-value"><input type="number" aria-label="${name} 값" data-number="${index}" ${mixed ? `placeholder="혼합" min="${min}" max="${max}"` : limits}><span>${unit.trim()}</span></label>
    </div>`
  }
  const segment = (options, value, fn) =>
    '<div class="segment">' +
    Object.entries(options)
      .map(([k, v]) =>
        cmd(
          v,
          () => {
            fn(k)
            reopen()
          },
          k === value ? 'active' : '',
          '',
          false,
          k === value,
        ),
      )
      .join('') +
    '</div>'
  const action = (a, ico, name, shortcut = '') =>
    `<button class="action" data-action="${a}">${icon(ico, 18)}${name}${shortcut ? `<kbd aria-hidden="true">${shortcut}</kbd>` : ''}</button>`
  const note = (text) => `<p class="small">${text}</p>`,
    rule = '<div class="rule"></div>'
  const row = (html) => '<div class="row">' + html + '</div>'
  const ico = (ic, title, fn, disabled = false, focusKey) =>
    cmd(icon(ic, 17), fn, '', title, disabled, undefined, focusKey)
  const sel = (name, options, value, fn) => {
    const index = inputs.push({ fn }) - 1
    return `<select aria-label="${name}" data-select="${index}">${value === null ? '<option disabled selected>혼합</option>' : ''}${Object.entries(
      options,
    )
      .map(([k, v]) => `<option value="${k}" ${value === k ? 'selected' : ''}>${v}</option>`)
      .join('')}</select>`
  }
  const checkbox = (checked, fn, disabled = false, label = '') => {
    const index = inputs.push({ fn }) - 1
    return `<input type="checkbox" data-check="${index}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}${label ? ` aria-label="${esc(label)}"` : ''}>`
  }
  const colorWell = (label, value, fn) => {
    const index = inputs.push({ fn }) - 1
    return `<label class="fill-well">${label}<input type="color" aria-label="${label}" data-well="${index}" value="${value}"></label>`
  }
  const advanced = (key, html, title = '세부 설정') =>
    `<details class="advanced-settings ${key}"${$('.' + key)?.open ? ' open' : ''}><summary>${title}</summary><div class="stack">${html}</div></details>`

  function drawPreviews(root = panel) {
    for (const c of root.querySelectorAll('[data-preview]')) {
      if (!c.closest('details:not([open])')) previews[c.dataset.preview](c)
    }
  }
  function setRange(slider, value, notify = false) {
    slider.value = value
    const control = inputs[slider.dataset.range]
    control.value = slider.valueAsNumber
    slider.closest('.range-control').querySelector('[data-number]').value = slider.value
    slider.style.setProperty(
      '--p',
      (100 * (slider.value - slider.min)) / (slider.max - slider.min) + '%',
    )
    if (notify) control.fn(control.value)
  }
  function bind() {
    drawPreviews()
    // Defer the texture generators until their swatches are actually requested.
    for (const details of panel.querySelectorAll('details:has([data-preview])'))
      details.addEventListener('toggle', () => {
        if (details.open && details.isConnected) drawPreviews(details)
      })
    function preview(slider, control) {
      slider.style.setProperty(
        '--p',
        (100 * (slider.value - slider.min)) / (slider.max - slider.min) + '%',
      )
      control.fn(slider.valueAsNumber)
    }
    function updateNumber(field, control) {
      const slider = field.closest('.range-control').querySelector('[data-range]')
      const prior = slider.value
      // Let the native slider apply the same bounds and step to typed values.
      slider.value = field.value || control.value
      if (slider.value !== prior || (control.mixed && field.value)) preview(slider, control)
      return slider.valueAsNumber
    }
    panel.onclick = (e) => {
      const b = e.target.closest('[data-cmd]')
      if (!b || b.disabled) return
      const focused = document.activeElement === b
      commands[b.dataset.cmd]()
      // A setting can rebuild its entire panel, including the focused button.
      if (focused && !b.isConnected && document.activeElement === document.body) {
        if (b.dataset.focusKey) {
          $(`[data-focus-key="${CSS.escape(b.dataset.focusKey)}"]`)?.focus({ preventScroll: true })
          return
        }
        const next = $(`[data-cmd="${b.dataset.cmd}"]`)
        if (next && next.textContent === b.textContent && next.title === b.title)
          next.focus({ preventScroll: true })
      }
    }
    for (const field of panel.querySelectorAll('[data-number]')) field.onfocus = () => field.select()
    panel.oninput = (e) => {
      const el = e.target
      if (el.hasAttribute('data-number')) {
        const control = inputs[el.dataset.number]
        // Keep each original value intact until mixed numeric input is confirmed.
        if (!control.mixed && el.value && el.validity.valid) updateNumber(el, control)
      } else if (el.hasAttribute('data-range')) {
        el.closest('.range-control').querySelector('[data-number]').value = el.value
        preview(el, inputs[el.dataset.range])
      }
    }
    panel.onkeydown = (e) => {
      const el = e.target
      if (!el.hasAttribute('data-number') || !['Enter', 'Escape'].includes(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') {
        const control = inputs[el.dataset.number]
        el.value = control.mixed ? '' : control.value
        if (!control.mixed) updateNumber(el, control)
      }
      el.blur()
    }
    panel.onchange = (e) => {
      const el = e.target
      const control = inputs[el.dataset.range ?? el.dataset.number]
      if (control) {
        if (el.hasAttribute('data-number')) {
          if (control.mixed && !el.value) return
          el.value = updateNumber(el, control)
        }
        if (control.mixed || control.value !== el.valueAsNumber) {
          control.mixed = false
          control.value = el.valueAsNumber
          control.end()
        }
      }
      inputs[el.dataset.select]?.fn(el.value)
      inputs[el.dataset.well]?.fn(el.value)
      inputs[el.dataset.check]?.fn(el.checked)
    }
  }

  return {
    directionMode: (follow, change) =>
      segment(
        { fixed: '각도 고정', follow: '획 방향 따라가기' },
        follow === null ? null : follow ? 'follow' : 'fixed',
        (mode) => change(mode === 'follow'),
      ),
    drawPreviews,
    setRange,
    preview,
    cmd,
    range,
    segment,
    action,
    note,
    rule,
    row,
    ico,
    sel,
    checkbox,
    colorWell,
    advanced,
    $,
    bind,
    reopen,
  }
}
