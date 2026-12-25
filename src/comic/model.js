export const uid = () => crypto.randomUUID()
export const clamp = (x, a, b) => Math.max(a, Math.min(x, b))
export const presets = [
  ['인스타툰', 1080, 1350],
  ['정사각형', 1080, 1080],
  ['세로 3:4', 1080, 1440],
  ['스토리', 1080, 1920],
  ['가로형', 1920, 1080],
  ['스크롤 웹툰', 800, 1200, 'scroll'],
]

export function newBook([name, width, height, mode = 'pages'], title = name) {
  const book = {
    version: 2,
    id: uid(),
    title,
    width,
    height,
    mode,
    pages: [],
    shelf: [],
    assets: {},
    signature: '',
    numbers: false,
  }
  book.pages.push(newPage(book))
  return book
}

export function newPage(book, count = 1) {
  const page = {
    height: book.height,
    gap: book.mode === 'scroll' ? 160 : 0,
    margin: Math.round(book.width * 0.04),
    gutter: Math.round(book.width * 0.025),
    border: 4,
    ink: '#252337',
    radius: 0,
    paper: '#ffffff',
    panels: [],
  }
  layout(book, page, count)
  return page
}

export function layout(book, page, count) {
  const rows = count === 3 ? [1, 2] : Array(count > 3 ? count / 2 : count).fill(count > 3 ? 2 : 1)
  const cells = rows.flatMap((cols, i) =>
    Array.from({ length: cols }, (_, j) => [
      j / cols,
      i / rows.length,
      (j + 1) / cols,
      (i + 1) / rows.length,
    ]),
  )
  const old = page.panels
  page.panels = cells.map((cell, i) => ({ ...old[i], cell, items: old[i]?.items ?? [], shape: null }))
  reflow(book, page)
  // Keep existing artwork when a layout has fewer frames.
  for (const extra of old.slice(count)) {
    const target = page.panels.at(-1)
    resizePanel(extra, target)
    target.items.push(...extra.items)
    target.background ??= extra.background
  }
}

function rect(book, page, [x, y, r, b]) {
  const m = page.margin,
    g = page.gutter
  const w = book.width - 2 * m + g,
    h = page.height - 2 * m + g
  return { x: m + x * w, y: m + y * h, w: Math.max(1, (r - x) * w - g), h: Math.max(1, (b - y) * h - g) }
}
export function resizeItem(item, factor) {
  for (const k of ['w', 'h', 'fontSize', 'tailX', 'tailY', 'padding', 'stroke'])
    if (typeof item[k] === 'number') item[k] *= factor
  if (item.type === 'stroke') item.weight *= factor
}
function resizePanel(panel, next) {
  if (panel.w && panel.h) {
    const factor = Math.min(next.w / panel.w, next.h / panel.h)
    for (const item of panel.items) {
      item.x = (item.x - panel.w / 2) * factor + next.w / 2
      item.y = (item.y - panel.h / 2) * factor + next.h / 2
      resizeItem(item, factor)
    }
  }
  const { x, y, w, h } = next
  Object.assign(panel, { x, y, w, h })
}
export function reflow(book, page) {
  for (const panel of page.panels) resizePanel(panel, rect(book, page, panel.cell))
}

export function moveDivider(book, page, axis, from, to) {
  const cells = page.panels.map((p) => p.cell)
  const before = cells.filter((c) => c[axis + 2] === from),
    after = cells.filter((c) => c[axis] === from)
  const min = (page.gutter + 64) / ((axis ? page.height : book.width) - 2 * page.margin + page.gutter)
  const low = Math.max(...before.map((c) => c[axis])) + min,
    high = Math.min(...after.map((c) => c[axis + 2])) - min
  if (!before.length || !after.length || low > high) return from
  const value = clamp(to, low, high)
  for (const c of before) c[axis + 2] = value
  for (const c of after) c[axis] = value
  reflow(book, page)
  return value
}

// Intersect the user's cut with opposite frame edges. Store diagonal masks
// relative to the frame so scaling a page also scales the clipping path.
export function splitPanel(book, page, p, a, b) {
  if (p.shape || Math.hypot(a.x - b.x, a.y - b.y) < 20) return false
  const horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)
  const axis = horizontal ? 1 : 0
  const length = horizontal ? p.w : p.h,
    depth = horizontal ? p.h : p.w
  const u = horizontal ? 'x' : 'y',
    v = horizontal ? 'y' : 'x'
  const slope = (b[v] - a[v]) / (b[u] - a[u])
  const start = a[v] - slope * a[u],
    end = start + slope * length
  const gap = page.gutter / 2
  if (Math.min(start, end) < gap + 60 || Math.max(start, end) > depth - gap - 60) return false
  const copy = { cell: p.cell.slice(), items: [] }
  if (Math.abs(start - end) < depth * 0.07) {
    const value =
      p.cell[axis] + (((start + end) / 2 + gap) / (depth + gap)) * (p.cell[axis + 2] - p.cell[axis])
    copy.cell[axis] = value
    p.cell[axis + 2] = value
  } else {
    const corners = (points) => (horizontal ? points : points.map(([x, y]) => [y, x]))
    p.shape = corners([
      [0, 0],
      [1, 0],
      [1, (end - gap) / depth],
      [0, (start - gap) / depth],
    ])
    copy.shape = corners([
      [0, (start + gap) / depth],
      [1, (end + gap) / depth],
      [1, 1],
      [0, 1],
    ])
  }
  page.panels.splice(page.panels.indexOf(p) + 1, 0, copy)
  reflow(book, page)
  return true
}

export function move(list, from, to) {
  if (from < 0 || to < 0 || from >= list.length || to >= list.length || from === to) return
  list.splice(to, 0, ...list.splice(from, 1))
}

export function clonePanel(panel) {
  const result = structuredClone(panel)
  const ids = new Map(result.items.map((item) => [item.id, uid()]))
  for (const item of result.items) {
    item.id = ids.get(item.id)
    if (item.target) item.target = ids.get(item.target)
  }
  return result
}

export function swapContent(page, from, to) {
  if (!page.panels[to] || from === to) return
  const a = page.panels[from],
    b = page.panels[to]
  const va = { ...a },
    vb = { ...b }
  resizePanel(va, b)
  resizePanel(vb, a)
  Object.assign(a, { items: vb.items, background: vb.background, notes: vb.notes })
  Object.assign(b, { items: va.items, background: va.background, notes: va.notes })
}

export function tail(item, panel) {
  const actor = item.target && panel.items.find((i) => i.id === item.target)
  if (!actor) return item
  const cx = actor.x + actor.w / 2,
    cy = actor.y + actor.h * 0.35
  const dx = item.x + item.w / 2 - cx,
    dy = item.y + item.h / 2 - cy
  const f = 1 / Math.max(Math.abs(dx) / (actor.w * 0.46), Math.abs(dy) / (actor.h * 0.31), 1)
  return { ...item, tailX: cx + dx * f - item.x, tailY: cy + dy * f - item.y }
}

export function usedAssets(book) {
  const ids = new Set()
  const scan = (panel) =>
    panel.items.forEach((item) => {
      if (item.type === 'image' || item.type === 'drawing') ids.add(item.asset)
    })
  book.pages.forEach((p) => p.panels.forEach(scan))
  book.shelf.forEach((s) => (s.page ? s.page.panels.forEach(scan) : scan(s.panel)))
  return ids
}
