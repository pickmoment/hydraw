import { ink } from '../scene/index.js'
import { presetPen, penDefaults } from '../geometry/pen-style.js'
export const defaultTool = 'transform'
export const tools = {
  blob: '도형 브러시',
  pen: '스마트 펜',
  fill: '채우기',
  text: '텍스트',
  transform: '선택',
  eraser: '지우개',
}
export const defaultKeys = { blob: 'B', pen: 'P', fill: 'F', text: 'T', transform: 'V', eraser: 'E' }

export function createState(doc) {
  // Tool choices survive document undo/redo without adding editing history.
  const references = new Map()
  const state = {
    doc,
    tool: defaultTool,
    panel: '',
    color: ink,
    pin: null,
    ids: new Set(),
    get selected() {
      return this.ids.size === 1 ? this.ids.values().next().value : null
    },
    set selected(value) {
      this.ball = null
      this.nodeEdit = null
      this.ids = new Set(value ? [value] : [])
    },
    ball: null,
    nodeEdit: null,
    cutIndex: 0,
    allHandles: false,
    simplify: 40,
    mode: 'move',
    sym: false,
    symAngle: 0,
    symOrigin: null,
    get center() {
      const { width, height, docId } = this.doc
      const p = this.symOrigin
      return p && p.docId === docId
        ? { x: p.x * width, y: p.y * height }
        : { x: width / 2, y: height / 2 }
    },
    rays: 2,
    pen: { ...presetPen('round'), smoothing: penDefaults.smoothing, penMode: 'free' },
    text: {
      fontId: 'noto',
      size: 64,
      weight: 700,
      align: 'left',
      spacing: 0,
      lineHeight: 1.4,
      boxWidth: null,
    },
    splitText: false,
    keepText: false,
    eraser: 48,
    blob: 140,
    shape: 'circle',
    primitive: '',
    sides: 5,
    blend: 0.55,
    roundness: 1,
    sub: false,
    gap: 5,
    fillMode: 'paint',
    dividerMode: 'free',
    showDividers: true,
    fillStyle: {
      type: 'solid',
      end: '#ffffff',
      startAlpha: 1,
      endAlpha: 1,
      pattern: 'none',
      strength: 0.5,
    },
    get fillReference() {
      const key = this.doc.docId
      if (!references.has(key)) references.set(key, { mode: 'all', ids: new Set() })
      return references.get(key)
    },
    eraseMode: 'stroke',
    snap: false,
    view: { x: 0, y: 0, s: 1 },
    picking: false,
    hand: false,
  }
  state.keys = { ...defaultKeys }
  try {
    const savedKeys = JSON.parse(localStorage.getItem('hydraw-shortcuts'))
    if (savedKeys && !savedKeys.text) {
      savedKeys.text = [...'TABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(
        (k) => k !== 'I' && !Object.values(savedKeys).includes(k),
      )
    }
    if (savedKeys && Object.keys(tools).every((k) => /^[A-HJ-Z]$/.test(savedKeys[k])))
      state.keys = Object.fromEntries(Object.keys(tools).map((k) => [k, savedKeys[k]]))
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
