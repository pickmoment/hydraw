import { ink } from '../scene/index.js'
import { layerEditable, layerVisible } from '../scene/hierarchy.js'
import { presetPen, penDefaults } from '../geometry/pen-style.js'
import { gapRadius } from '../geometry/gaps.js'
import { defaultFeel } from '../watercolor/feel.js'
import { tools } from '../ui/tool-labels.js'
export { tools }
export const defaultTool = 'transform'
export const defaultKeys = {
  transform: 'V',
  sketch: 'B',
  pen: 'P',
  fill: 'F',
  touch: 'R',
  text: 'T',
  wash: 'W',
  eraser: 'E',
  draw: 'D',
}

export function createState(doc) {
  // Tool choices survive document undo/redo without adding editing history.
  const references = new Map()
  const layerIds = new Map()
  const state = {
    doc,
    tool: defaultTool,
    get hasTouch() {
      return navigator.maxTouchPoints > 0
    },
    panel: '',
    color: ink,
    get currentLayer() {
      const { docId, layers } = this.doc
      if (!layerIds.has(docId)) {
        try {
          layerIds.set(docId, sessionStorage.getItem('hydraw-layer-' + docId))
        } catch {}
      }
      const selected = layers.find((layer) => layer.id === layerIds.get(docId))
      if (selected) return selected
      const first = layers.findLast((layer) => layerEditable(layer)) ?? layers.at(-1)
      this.pin = first.id
      return first
    },
    get pin() {
      return this.currentLayer.id
    },
    set pin(id) {
      const { docId } = this.doc
      layerIds.set(docId, id)
      if (this.animation) queueMicrotask(this.animation.syncLayer)
      try {
        sessionStorage.setItem('hydraw-layer-' + docId, id)
      } catch {}
    },
    ids: new Set(),
    faceSelection: null,
    editingSelection: false,
    get editingProperties() {
      return this.editingSelection && (this.tool === 'fill' || this.tool === 'pen')
    },
    dividerSelection: [],
    get selectedDivider() {
      return this.dividerSelection.length === 1 ? this.dividerSelection[0] : null
    },
    get selected() {
      return this.ids.size === 1 ? this.ids.values().next().value : null
    },
    set selected(value) {
      this.faceSelection = null
      this.editingSelection = false
      this.dividerSelection = []
      this.nodeEdit = null
      this.ids = new Set(value ? [value] : [])
    },
    nodeEdit: null,
    nodeScaleStep: 1,
    cutIndex: 0,
    allHandles: false,
    autoMergeNodes: false,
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
    fillBoundary: 'both',
    traceMode: false,
    traceStyle: 'whole',
    traceStrength: 0.75,
    perspective: [],
    eraseSection: false,
    eraseUnsplit: true,
    holdShape: true,
    smoothJoin: false,
    sketchGap: 8,
    shortGuide: 8,
    get sectionEraser() {
      return this.quickErase || (this.eraseDivider && this.eraseSection)
    },
    traceScope: 'all',
    get traceLayers() {
      const layers = this.traceScope === 'current' ? [this.currentLayer] : this.doc.layers
      return layers.filter((layer) => layerVisible(layer) && layer.dividers?.length)
    },
    get sketching() {
      return this.tool === 'sketch'
    },
    get tracing() {
      return this.tool === 'pen' && !this.editingSelection && this.traceMode && this.showDividers
    },
    eraseDivider: false,
    dividerMode: 'free',
    showDividers: true,
    snapDividers: true,
    touchSize: 84,
    wash: {
      feel: { ...defaultFeel },
      medium: 'watercolor',
      tip: 'round',
      size: 64,
      water: 0.62,
      load: 0.86,
      auto: true,
      color: '#2368b4',
      thickness: 0.75,
      light: 315,
      particles: 0.6,
      stencil: 'none',
      tileSize: 18,
      grout: 0.18,
      groutColor: '#ddd5c6',
      guide: 'free',
      guideOpacity: 0.65,
      guideStrength: 1,
      guideGuard: 1,
      guideGap: gapRadius,
    },
    touchStrength: 0.5,
    fillStyle: {
      protectLines: false,
      continuous: true,
      preview: true,
      grainScale: 1,
      character: 0.5,
      grainAngle: 0,
      look: 'plain',
      lookStrength: 0.5,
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
    view: { x: 0, y: 0, s: 1, rotation: 0 },
    picking: false,
    hand: false,
  }
  state.keys = { ...defaultKeys }
  try {
    const savedKeys = JSON.parse(localStorage.getItem('hydraw-shortcuts'))
    if (savedKeys && !savedKeys.wash) {
      const used = Object.values(savedKeys)
      savedKeys.wash = [...'WASDGHJKMNOQUXYZ'].find((key) => !used.includes(key))
    }
    if (savedKeys && Object.keys(tools).every((k) => /^[A-HJ-Z]$/.test(savedKeys[k]))) {
      state.keys = Object.fromEntries(Object.keys(tools).map((k) => [k, savedKeys[k]]))
      // Older bindings may already use D for a tool.
      const used = Object.values(state.keys)
      state.keys.draw =
        /^[A-HJ-Z]$/.test(savedKeys.draw) && !used.includes(savedKeys.draw)
          ? savedKeys.draw
          : [...'DASGHJKMNOQUXYZ'].find((key) => !used.includes(key))
    }
  } catch {}
  return state
}
export function selection(state) {
  function selected() {
    if (state.selectedDivider) return state.selectedDivider
    const id = state.selected
    if (id) return state.currentLayer.items.find((item) => item.id === id)
  }
  function activeLayer() {
    return state.currentLayer
  }

  return { selected, activeLayer }
}
