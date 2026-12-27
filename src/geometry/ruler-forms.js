import paper from 'paper'

export const circularForm = (form) => ['sector', 'arch', 'ellipseArc'].includes(form)
export const adjustableHeight = ({ form }) =>
  [
    'ellipse',
    'rect',
    'round',
    'diamond',
    'trapezoid',
    'slant',
    'heart',
    'isosceles',
    'custom',
    'ellipseArc',
    'wave',
    'french',
  ].includes(form)

const path = (d) => new paper.Path({ pathData: d, insert: false })

function triangle({ form, w, h, apex }) {
  if (form === 'equilateral') h = (w * Math.sqrt(3)) / 2
  else if (form === 'equal') h = w
  else if (form === 'wide' || form === 'mirror') h = w / Math.sqrt(3)
  const top = { equilateral: 0.5, isosceles: 0.5, custom: apex / 100, mirror: 1 }[form] ?? 0
  return path(`M0 0H${w}L${w * top} ${-h}Z`)
}

function rectangle({ w, h, corner, corners }) {
  const radius = (Math.min(w, h) * corner) / 100
  const [tl, tr, br, bl] = corners.map((enabled) => (enabled ? radius : 0))
  const turn = (r, x, y) => (r ? `A${r} ${r} 0 0 1 ${x} ${y}` : '')
  // With a 50% radius adjacent arcs meet. Drop zero-length straight segments.
  return path(
    `M${tl} 0H${w - tr}${turn(tr, w, tr)}V${h - br}${turn(br, w - br, h)}H${bl}${turn(bl, 0, h - bl)}V${tl}${turn(tl, tl, 0)}Z`,
  ).reduce()
}

function polygon({ form, sides, tips, inner }) {
  const star = form === 'star'
  const n = star ? 2 * tips : sides
  const segments = Array.from({ length: n }, (_, j) => {
    const a = (2 * Math.PI * j) / n
    const radius = star && j % 2 ? inner / 100 : 1
    return [Math.sin(a) * radius, -Math.cos(a) * radius]
  })
  return new paper.Path({ segments, closed: true, insert: false })
}

// A constant width and height describe the whole wave train. Two tangent
// cubic half-waves per cycle keep the peaks at exactly half the height.
function wave({ waves, flip }) {
  const y = ((flip ? 1 : -1) * 4) / 3
  return path('M0 0' + `c1 ${y} 2 ${y} 3 0c1 ${-y} 2 ${-y} 3 0`.repeat(waves))
}

function outline(r) {
  const { kind, form, w, h } = r
  if (kind === 'triangle' || form === 'custom') return triangle(r)
  if (form === 'polygon' || form === 'star') return polygon(r)
  if (form === 'circle' || form === 'ellipse')
    return new paper.Path.Ellipse({ rectangle: [0, 0, w, form === 'circle' ? w : h], insert: false })
  if (form === 'rect') return new paper.Path.Rectangle({ rectangle: [0, 0, w, h], insert: false })
  if (form === 'round') return rectangle(r)
  if (form === 'diamond') return path('M50 0L100 50L50 100L0 50Z')
  if (form === 'trapezoid') {
    const inset = (100 - r.topWidth) / 2
    return path(`M0 100H100L${100 - inset} 0H${inset}Z`)
  }
  if (form === 'slant') {
    const dx = Math.abs(r.slant)
    const shape = path(`M0 100H${100 - dx}L100 0H${dx}Z`)
    if (r.slant < 0) shape.scale(-1, 1)
    return shape
  }
  if (form === 'wave') return wave(r)
  if (form === 'french') {
    const shape = path(`M0 100C0 ${100 - r.bend} 100 ${r.bend} 100 0`)
    if (r.flip) shape.scale(-1, 1)
    return shape
  }
  return path(`M50 94C42 84 0 57 0 28C0 0 35 -11 50 ${r.notch}C65 -11 100 0 100 28C100 57 58 84 50 94Z`)
}

// Keep the center fixed when changing the sweep. A full ring has two
// independent closed contours, so there's no seam when tracing or filling.
function arcs({ form, w, h, sweep, hole }) {
  const sector = form === 'sector'
  const rx = w / 2
  const ry = form === 'ellipseArc' ? h / 2 : rx
  const ratio = sector ? hole / 100 : 0
  if (sweep === 360) {
    const ellipse = (scale) =>
      new paper.Path.Ellipse({
        center: [0, 0],
        radius: [rx * scale, ry * scale],
        insert: false,
      })
    return ratio ? [ellipse(1), ellipse(ratio)] : [ellipse(1)]
  }
  const half = (sweep * Math.PI) / 360
  const x = rx * Math.sin(half),
    y = -ry * Math.cos(half)
  const large = sweep > 180 ? 1 : 0
  let d = `M${-x} ${y}A${rx} ${ry} 0 ${large} 1 ${x} ${y}`
  if (ratio)
    d += `L${x * ratio} ${y * ratio}A${rx * ratio} ${ry * ratio} 0 ${large} 0 ${-x * ratio} ${y * ratio}Z`
  else if (sector) d += 'L0 0Z'
  return [path(d)]
}

export function rulerPaths(r) {
  if (r.kind === 'straight')
    return [-r.h / 2, r.h / 2].map(
      (v) => new paper.Path.Line({ from: [-r.w / 2, v], to: [r.w / 2, v], insert: false }),
    )
  if (circularForm(r.form)) return arcs(r)
  const shape = outline(r)
  const scale = r.w / shape.bounds.width
  shape.scale(scale, adjustableHeight(r) ? r.h / shape.bounds.height : scale)
  shape.position = [0, 0]
  return [shape]
}
