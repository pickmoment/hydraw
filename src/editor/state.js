import { ink } from '../scene/index.js'
import { presetPen, penDefaults } from '../geometry/pen-style.js'
export const defaultTool = 'transform'
export const tools = {
  transform: '선택',
  sketch: '밑그림',
  pen: '스마트 펜',
  fill: '채우기',
  touch: '터치 브러시',
  text: '텍스트',
  eraser: '지우개',
}
export const defaultKeys = {
  transform: 'V',
  sketch: 'B',
  pen: 'P',
  fill: 'F',
  touch: 'R',
  text: 'T',
  eraser: 'E',
}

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
    dividerSelection: [],
    get selectedDivider() {
      return this.dividerSelection.length === 1 ? this.dividerSelection[0] : null
    },
    get selected() {
      return this.ids.size === 1 ? this.ids.values().next().value : null
    },
    set selected(value) {
      this.dividerSelection = []
      this.nodeEdit = null
      this.ids = new Set(value ? [value] : [])
    },
    nodeEdit: null,
    nodeScaleStep: 1,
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
    eraserEdge: { fade: 0, remaining: 0 },
    gap: 5,
    traceMode: false,
    get sketching() {
      return this.tool === 'sketch'
    },
    get tracing() {
      return this.tool === 'pen' && this.traceMode && this.showDividers && !!this.doc.dividers?.length
    },
    eraseDivider: false,
    dividerMode: 'free',
    showDividers: true,
    snapDividers: true,
    touchSize: 84,
    touchStrength: 0.5,
    fillStyle: {
      overpaint: false,
      coatOpacity: 0.4,
      fade: 0,
      edgeAlpha: 0,
      offset: 0,
      type: 'solid',
      end: '#ffffff',
      startAlpha: 1,
      endAlpha: 1,
      medium: 'plain',
      strength: 0.7,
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
    if (savedKeys && Object.keys(tools).every((k) => /^[A-HJ-Z]$/.test(savedKeys[k])))
      state.keys = Object.fromEntries(Object.keys(tools).map((k) => [k, savedKeys[k]]))
  } catch {}
  return state
}
export function selection(state) {
  function selected() {
    if (state.selectedDivider) return state.selectedDivider
    return state.doc.layers.flatMap((l) => l.items).find((i) => i.id === state.selected)
  }
  function activeLayer() {
    return (
      state.doc.layers.find((l) => l.id === state.pin) ||
      state.doc.layers.find(
        (l) => l.role === (['fill', 'touch'].includes(state.tool) ? 'fill' : 'ink'),
      ) ||
      state.doc.layers.at(-1)
    )
  }

  return { selected, activeLayer }
}
