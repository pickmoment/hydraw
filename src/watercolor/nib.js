// The angle is the long edge of the tip, clockwise from the paper's x axis.
// The corner radius approximates the painted outline for the cursor.
const profiles = {
  watercolor: { flat: [0.32, 50], dry: [0.42, 50] },
  oil: { oilFlat: [0.38, 25], knife: [0.22, 0], scrape: [0.22, 0] },
  acrylic: { flat: [0.43, 25], knife: [0.26, 0] },
  gouache: { flat: [0.43, 25] },
  pastel: { charcoal: [0.54, 50] },
  print: { roller: [0.62, 0] },
}

export function nibShape({ medium, tip, brushAngle }) {
  const profile = profiles[medium]?.[tip]
  if (!profile) return
  const [aspect, radius] = profile
  return { aspect, radius, angle: brushAngle ?? (tip === 'roller' ? 0 : 127) }
}

// Project both the stroke and each pixel onto the same axes. Compute these
// once per stroke, keeping the original slant and exact cardinal directions.
export function nibAxes(settings) {
  const shape = nibShape(settings)
  if (!shape) return { aspect: 1, ux: 1, uy: 0, vx: 0, vy: 1 }
  const { aspect, angle } = shape
  const radians = (angle * Math.PI) / 180
  const ux = angle === 127 ? -0.6 : angle === 90 ? 0 : Math.cos(radians)
  const uy = angle === 127 ? 0.8 : angle === 180 ? 0 : Math.sin(radians)
  return { aspect, ux, uy, vx: uy, vy: -ux }
}
