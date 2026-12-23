import { icon } from '../icons.js'

// Each render gets fresh handler lists matching the newly generated data-* indices.
export function createControls(panel, reopen) {
  const $ = (q) => panel.querySelector(q)
  const commands = [],
    inputs = []
  function cmd(label, fn, cls = '', title = '', disabled = false) {
    const index = commands.push(fn) - 1
    return `<button class="${cls}" data-cmd="${index}" ${title ? 'title="' + title + '" aria-label="' + title + '"' : ''} ${disabled ? 'disabled' : ''}>${label}</button>`
  }
  function range(name, value, fn, min = 0, max = 100, unit = '%', end = () => {}) {
    value = Math.round(value)
    const index = inputs.push({ fn, end, unit }) - 1
    return `<label><span class="line"><h3>${name}</h3><output>${value}${unit}</output></span><input aria-label="${name}" data-range="${index}" type="range" value="${value}" min="${min}" max="${max}" style="--p:${((value - min) / (max - min)) * 100}%"></label>`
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
        ),
      )
      .join('') +
    '</div>'
  const action = (a, ico, name) =>
    `<button class="action" data-action="${a}">${icon(ico, 18)}${name}</button>`
  const note = (text) => `<p class="small">${text}</p>`,
    rule = '<div class="rule"></div>'
  const row = (html) => '<div class="row">' + html + '</div>'
  const ico = (ic, title, fn, disabled = false) => cmd(icon(ic, 17), fn, '', title, disabled)
  const sel = (name, options, value, fn) => {
    const index = inputs.push({ fn }) - 1
    return `<select aria-label="${name}" data-select="${index}">${Object.entries(options)
      .map(([k, v]) => `<option value="${k}" ${value === k ? 'selected' : ''}>${v}</option>`)
      .join('')}</select>`
  }
  const checkbox = (checked, fn, disabled = false) => {
    const index = inputs.push({ fn }) - 1
    return `<input type="checkbox" data-check="${index}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}>`
  }
  const advanced = (key, html) =>
    `<details class="advanced-settings ${key}"${$('.' + key)?.open ? ' open' : ''}><summary>세부 설정</summary><div class="stack">${html}</div></details>`

  function bind() {
    panel.onclick = (e) => {
      const b = e.target.closest('[data-cmd]')
      if (b && !b.disabled) commands[b.dataset.cmd]()
    }
    panel.oninput = (e) => {
      const el = e.target,
        r = inputs[el.dataset.range]
      if (!r) return
      el.previousElementSibling.querySelector('output').textContent = el.value + r.unit
      el.style.setProperty('--p', (100 * (el.value - el.min)) / (el.max - el.min) + '%')
      r.fn(+el.value)
    }
    panel.onchange = (e) => {
      const el = e.target
      inputs[el.dataset.range]?.end()
      inputs[el.dataset.select]?.fn(el.value)
      inputs[el.dataset.check]?.fn(el.checked)
    }
  }

  return { cmd, range, segment, action, note, rule, row, ico, sel, checkbox, advanced, $, bind, reopen }
}
