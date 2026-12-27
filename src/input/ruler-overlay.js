import { rulerGeometry, rulerHandles } from './sketch-ruler.js'
import { alignmentOverlay } from './smart-guides.js'
import { circularForm } from '../geometry/ruler-forms.js'

// The divisions are document pixels. Thin the marks as the view zooms out.
function ticks(width, height, px) {
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
  const unit = steps.find((n) => n >= Math.max(5 * px, width / 250)) ?? 1000
  let marks = '',
    labels = ''
  for (let i = 0; i * unit <= width; i++) {
    const x = i * unit - width / 2
    const size = Math.min(height * 0.2, px * (i % 10 === 0 ? 12 : i % 5 === 0 ? 8 : 4))
    marks += `M${x} ${-height / 2}v${size}M${x} ${height / 2}v${-size}`
    if (i % 10 === 0 && height > 48 * px && i * unit < width - 26 * px)
      labels += `<text x="${x + 3 * px}" y="${-height / 2 + 20 * px}">${i * unit}</text>`
  }
  return `<path d="${marks}" stroke="currentColor" stroke-width="${px}" opacity=".8"/>
    <g fill="currentColor" font-size="${10 * px}" font-weight="600">${labels}</g>`
}

const glyphs = {
  rotate: 'M5 -5V-1H1M5 -1A5 5 0 1 0 4 3',
  scale: 'M-4 0V-4H0M-4 -4L4 4M0 4H4V0',
  left: 'M-4 0H4M-1 -3L-4 0L-1 3M1 -3L4 0L1 3',
}

export function rulerOverlay(s, px) {
  const r = s.rulerPreview ?? s.ruler
  const { x, y, w, angle, kind } = r
  const { edges, h, bounds } = rulerGeometry(r)
  const a = w / 2,
    b = h / 2
  const straight = kind === 'straight'
  const circular = circularForm(r.form)
  const corner = circular ? Math.SQRT1_2 : 1
  const body = straight
    ? `<rect x="${-a}" y="${-b}" width="${w}" height="${h}" rx="${4 * px}" fill="#34c6c2" fill-opacity=".18" stroke="currentColor" stroke-width="${px}"/>` +
      ticks(w, h, px)
    : ''
  const handles = rulerHandles(r, px)
  const dimensions = circular
    ? `중심각 ${r.sweep}°`
    : Math.round(w) + (straight ? '' : ' × ' + Math.round(h)) + ' px'
  const label = (r.locked ? '▣ ' : '') + angle + '°' + '  ·  ' + dimensions
  const badgeWidth = 18 + 6.3 * label.length
  const fill =
    straight || kind === 'curve'
      ? ''
      : `<path d="${edges.join(' ')}" fill-rule="evenodd" fill="#34c6c2" fill-opacity=".13"/>`
  const frame = circular
    ? `<ellipse rx="${a}" ry="${b}"/>`
    : `<rect x="${-a}" y="${-b}" width="${w}" height="${h}"/>`
  const contours = edges
    .map(
      (d, i) =>
        `<path data-ruler-edge="${i}" d="${d}" fill="none" stroke="currentColor" stroke-width="${1.6 * px}"/>`,
    )
    .join('')
  let html = `<g data-ruler="${kind}" color="#087c79" stroke-linecap="round" stroke-linejoin="round">
    <g transform="translate(${x} ${y}) rotate(${angle})">
      ${body}
      ${handles.rotate ? `<path d="M0 ${-b}v${-25 * px}" stroke="currentColor" stroke-width="${1.2 * px}"/>` : ''}
      ${
        !straight
          ? `<g fill="none" stroke="currentColor" stroke-opacity=".36" stroke-width="${px}" stroke-dasharray="${4 * px} ${4 * px}">${frame}</g>
        <path d="M${a * corner} ${b * corner}l${15 * px} ${15 * px}M${-5 * px} 0H${5 * px}M0 ${-5 * px}V${5 * px}" stroke="currentColor" stroke-width="${px}"/>`
          : ''
      }
    </g>${fill}${contours}`
  if (s.rulerTargets && s.smartGuides !== false)
    html += alignmentOverlay(
      [bounds.left, bounds.right],
      [bounds.top, bounds.bottom],
      s.rulerTargets,
      px,
    )
  // Keep the readout upright and off the drawing edge.
  const inside = straight && w > (badgeWidth + 56) * px && h > 50 * px
  const position = inside
    ? `translate(${x} ${y}) rotate(${angle > 90 ? angle - 180 : angle < -90 ? angle + 180 : angle})`
    : circular
      ? `translate(${x} ${y + Math.max(a, b) + 24 * px})`
      : `translate(${bounds.center.x} ${bounds.bottom + 24 * px})`
  html += `<g transform="${position} scale(${px})">
      <rect x="${-badgeWidth / 2}" y="-10" width="${badgeWidth}" height="20" rx="6" fill="#075e5f" stroke="#fff" stroke-opacity=".8"/>
      <text y="4" font-size="11" font-weight="600" text-anchor="middle" fill="white">${label}</text>
    </g>`
  for (const [key, p] of Object.entries(handles)) {
    html += `<g data-ruler-handle="${key}" transform="translate(${p.x} ${p.y}) rotate(${angle}) scale(${px})">
      <circle r="9.5" fill="white" stroke="currentColor" stroke-width="1.6"/>
      <path d="${glyphs[key] ?? glyphs.left}" stroke="currentColor" stroke-width="1.6" fill="none"/></g>`
  }
  if (s.rulerPoint)
    html += `<circle data-ruler-point="" cx="${s.rulerPoint.x}" cy="${s.rulerPoint.y}" r="${5 * px}" fill="#05867f" stroke="white" stroke-width="${2 * px}"/>`
  return html + '</g>'
}
