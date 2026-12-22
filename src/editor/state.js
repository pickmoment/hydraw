import { ink } from '../scene/index.js'
export const tools = {
  blob: '블롭',
  pen: '스마트 펜',
  fill: '채우기',
  transform: '변형',
  eraser: '지우개',
}
export const defaultKeys = { blob: 'B', pen: 'P', fill: 'F', transform: 'V', eraser: 'E' }

export function createState(doc) {
  // Tool choices survive document undo/redo without adding editing history.
  const references = new Map()
  const state = {
    doc,
    tool: 'pen',
    panel: '',
    color: ink,
    pin: null,
    selected: null,
    mode: 'move',
    sym: 'none',
    rays: 6,
    pen: 12,
    eraser: 48,
    blob: 140,
    tip: 'round',
    smoothing: 0.55,
    shape: 'circle',
    blend: 0.55,
    roundness: 1,
    sub: false,
    gap: 5,
    get fillReference() {
      const key = this.doc.docId
      if (!references.has(key)) references.set(key, { mode: 'all', ids: new Set() })
      return references.get(key)
    },
    eraseMode: 'stroke',
    snap: false,
    view: { x: 0, y: 0, s: 1 },
    picking: false,
  }
  state.keys = { ...defaultKeys }
  try {
    const savedKeys = JSON.parse(localStorage.getItem('hydraw-shortcuts'))
    if (savedKeys && Object.keys(tools).every((k) => /^[A-HJ-Z]$/.test(savedKeys[k])))
      state.keys = savedKeys
  } catch {}
  return state
}
export function selection(state) {
  function selected() {
    return state.doc.layers.flatMap((l) => l.items).find((i) => i.id === state.selected)
  }
  function activeLayer() {
    return (
      state.doc.layers.find((l) => l.id === state.pin) ||
      state.doc.layers.find(
        (l) => l.role === (['blob', 'fill'].includes(state.tool) ? 'fill' : 'ink'),
      ) ||
      state.doc.layers.at(-1)
    )
  }

  return { selected, activeLayer }
}
