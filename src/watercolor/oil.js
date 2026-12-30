import { defaultFeel, speedPressure } from './feel.js'
import { mixPigments } from './pigment.js'
import { nibAxes } from './nib.js'

const side = 64
const count = side * side
const unit = 1024 // Height units per canvas pixel.
const bundles = 9
const clamp = (x) => Math.max(0, Math.min(1, x))
const mix = (a, b, t) => a + (b - a) * t

function noise(n) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return n / 2147483648
}

function fibre(x, seed) {
  const i = Math.floor(x)
  const t = x - i
  return mix(noise(seed + i), noise(seed + i + 1), t * t * (3 - 2 * t))
}

// Interlaced warp and weft. Thin scumbles catch on the raised threads first.
const weave = Float32Array.from({ length: count }, (_, i) => {
  const x = ((i % side) * Math.PI) / 2
  const y = (Math.floor(i / side) * Math.PI) / 2
  return 0.29 * (Math.cos(x) + Math.cos(y)) + 0.38 * Math.sin((x + y) / 2)
})

function brush(settings) {
  const { tip, color, size, thickness = 0.7 } = settings
  const knife = tip === 'knife'
  const scrape = tip === 'scrape'
  const blade = knife || scrape
  const flat = tip === 'oilFlat'
  const tube = tip === 'tube'
  const pigment = color
    .slice(1)
    .match(/../g)
    .map((c) => parseInt(c, 16))
  return {
    feel: defaultFeel,
    ...settings,
    knife,
    scrape,
    blade,
    flat,
    tube,
    pigment,
    thickness,
    axes: settings.axes ?? nibAxes({ medium: 'oil', tip, brushAngle: settings.brushAngle }),
    volume: 0.045 + thickness ** 1.4 * Math.min(8, 1 + 0.068 * size),
    carried: Array.from({ length: bundles }, () => ({ color: pigment, mass: 0 })),
  }
}

// The displayed RGB is only a view. Relighting always starts with the same
// unlit pigments, so highlights never accumulate as the light is rotated.
function lightAt(degrees) {
  const a = (degrees * Math.PI) / 180
  return { x: Math.cos(a) / 127, y: Math.sin(a) / 127 }
}

export function createOil(canvas) {
  const { width, height } = canvas
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const cols = Math.ceil(width / side)
  const tiles = new Map()
  const relief = new Map()
  const changes = new Map()
  const dirty = new Set()
  let current, last
  let light = lightAt(315)

  function tileAt(x, y, create = true) {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const left = x - (x % side)
    const top = y - (y % side)
    const key = (top * cols + left) / side
    let tile = tiles.get(key)
    if (!tile && create) {
      const image = ctx.getImageData(left, top, side, side)
      tile = {
        key,
        left,
        top,
        image,
        base: image.data.slice(),
        heights: new Uint16Array(count),
        wet: new Uint8Array(count),
        normals: null,
      }
      tiles.set(key, tile)
    }
    return tile
  }

  // Include the adjacent tile at seams when differencing the height field.
  function heightAt(x, y) {
    return tileAt(x, y, false)?.heights[(y % side) * side + (x % side)] ?? 0
  }

  function normals(tile) {
    const { heights, left, top } = tile
    const out = (tile.normals ??= new Int8Array(3 * count))
    for (let i = 0; i < count; i++) {
      if (!heights[i]) continue
      const x = i % side,
        y = i >> 6
      const dx =
        (x ? heights[i - 1] : heightAt(left - 1, top + y)) -
        (x < side - 1 ? heights[i + 1] : heightAt(left + side, top + y))
      const dy =
        (y ? heights[i - side] : heightAt(left + x, top - 1)) -
        (y < side - 1 ? heights[i + side] : heightAt(left + x, top + side))
      const z = 2 * unit
      const scale = 127 / Math.sqrt(dx * dx + dy * dy + z * z)
      out[3 * i] = Math.round(dx * scale)
      out[3 * i + 1] = Math.round(dy * scale)
      out[3 * i + 2] = Math.round(z * scale)
    }
    return out
  }

  function render(tile, rebuild = false) {
    const { image, left, top, base, heights } = tile
    const n = rebuild || !tile.normals ? normals(tile) : tile.normals
    const data = image.data
    data.set(base)
    for (let i = 0; i < count; i++) {
      if (!heights[i]) continue
      const horizontal = n[3 * i] * light.x + n[3 * i + 1] * light.y
      const z = n[3 * i + 2] / 127
      const relief = Math.min(1, heights[i] / 235)
      const diffuse = 1 + relief * (0.39 * horizontal + 0.33 * (z - 1))
      // Blinn highlights on the crest, attenuated on thin films.
      let shine = clamp(0.42 * horizontal + 0.9075 * z)
      for (let j = 0; j < 5; j++) shine *= shine
      const specular = shine * relief * 0.31
      const gain = diffuse * (1 - specular)
      const j = i * 4
      data[j] = base[j] * gain + 255 * specular
      data[j + 1] = base[j + 1] * gain + 252 * specular
      data[j + 2] = base[j + 2] * gain + 244 * specular
    }
    ctx.putImageData(image, left, top)
  }

  function relight(angle, onTile) {
    if (current) return
    light = lightAt(angle)
    for (const tile of tiles.values()) {
      if (!tile.heights.some(Boolean)) continue
      render(tile)
      onTile?.(tile.left, tile.top)
    }
  }

  function snapshot(tile) {
    let before = changes.get(tile)
    if (!before) {
      before = {
        display: tile.image.data.slice(),
        base: tile.base.slice(),
        heights: tile.heights.slice(),
        wet: tile.wet.slice(),
        depth: new Float32Array(count),
      }
      changes.set(tile, before)
    }
    return before
  }

  function flush() {
    for (const tile of dirty) render(tile, true)
    dirty.clear()
  }

  function neighbor(x, y) {
    const tile = tileAt(x, y, false)
    if (!tile || dirty.has(tile) || !tile.heights.some(Boolean)) return
    snapshot(tile)
    dirty.add(tile)
  }

  // Individual bundles carry different mixtures across a color boundary.
  // Read from the start of the stroke to avoid repeatedly picking up the
  // brush's own fresh paint at high pointer sampling rates.
  function pickup(b, dx, dy, distance) {
    const { tube, scrape, knife, water, pigment, carried } = current
    if (tube || scrape || (!water && !knife)) return carried
    const response = distance ? 1 - Math.exp(-distance / (0.52 * b.r)) : 1
    const horizontal = distance ? -dy / distance : 0
    const vertical = distance ? dx / distance : 1
    return carried.map((prior, k) => {
      const offset = ((2 * k) / (bundles - 1) - 1) * b.r * 0.83
      const x = Math.floor(b.x + horizontal * offset),
        y = Math.floor(b.y + vertical * offset)
      const tile = current.mask?.(x, y) ? null : tileAt(x, y, false)
      const original = changes.get(tile) ?? tile
      const i = (y % side) * side + (x % side)
      const mass = original?.wet[i] ? original.base[4 * i + 3] / 255 : 0
      const source = mass ? original.base.subarray(4 * i, 4 * i + 3) : pigment
      if (knife && !b.load) {
        // A clean knife loses material along its path, never picking up the
        // selected palette color as it leaves the wet area.
        return {
          color: mass ? mixPigments(prior.color, source, prior.mass ? response : 1) : prior.color,
          mass: mix(prior.mass, mass, mass ? response : 0.18 * response),
        }
      }
      const weight = knife ? 0.95 : water * 0.78
      const target = mixPigments(pigment, source, weight * mass)
      const ratio = mass ? response : response * (knife ? 0.18 : 0.48)
      return {
        color: mixPigments(prior.color, target, ratio),
        mass: mix(prior.mass, mass, ratio),
      }
    })
  }

  function sweep(tile, a, b, x0, y0, x1, y1) {
    const { blade, knife, scrape, flat, tube, axes, size, seed, thickness, volume } = current
    const { aspect, ux, uy, vx, vy } = axes
    const texture = current.feel.texture
    const { left, top, heights, base, wet } = tile
    const dx = b.x - a.x,
      dy = b.y - a.y
    const u = dx * ux + dy * uy
    const v = (dx * vx + dy * vy) / aspect
    // Minimize the nib's own distance function along the segment. Euclidean
    // projection would leave a sawtooth edge between successive square dabs.
    const ax = blade ? Math.sign(u) : flat ? Math.cbrt(u) : u
    const ay = blade ? Math.sign(v) : flat ? Math.cbrt(v) : v
    const length2 = u * ax + v * ay
    const inverse = length2 ? 1 / (blade ? length2 : Math.hypot(u, v)) : 0
    let before = changes.get(tile)
    let edges = 0
    for (let y = y0; y < y1; y++) {
      const py = y + 0.5 - a.y
      for (let x = x0; x < x1; x++) {
        const px = x + 0.5 - a.x
        const h = px * ux + py * uy
        const k = (px * vx + py * vy) / aspect
        const t = length2 ? clamp((h * ax + k * ay) / length2) : 1
        const r = mix(a.r, b.r, t)
        const du = (h - t * u) / r,
          dv = (k - t * v) / r
        const d = blade
          ? Math.max(Math.abs(du), Math.abs(dv))
          : flat
            ? Math.sqrt(Math.sqrt(du ** 4 + dv ** 4))
            : Math.sqrt(du * du + dv * dv)
        if (d > 1.15) continue
        const i = (y - top) * side + x - left
        const strength = Math.fround(1.2 - d)
        if (before && before.depth[i] >= strength) continue
        const across = inverse ? (du * v - dv * u) * inverse : flat || blade ? du : -dv
        const grain = noise(x + 8192 * y)
        const tooth = texture * (weave[i] * 0.42 + grain * 0.52)
        const pressure = mix(a.p, b.p, t)
        const load = mix(a.load, b.load, t)
        const travel = mix(a.travel, b.travel, t)
        let ridge = 0,
          hairs = 0
        if (!tube && !blade) {
          const strand =
            across * size * 0.48 + 0.85 * fibre(travel * 0.025 + across * 2, seed + 223) + 0.12 * grain
          hairs = fibre(strand * 0.65, seed)
          ridge = texture * (0.63 * hairs + 0.37 * fibre(strand * 0.19, seed + 67))
          hairs *= texture
        }
        const coverage =
          clamp(0.5 + (1 - d + 0.084 * ridge + 0.009 * tooth) * r * (blade ? 0.5 : 1)) *
          (1 - (current.mask?.(x, y) ?? 0))
        if (!coverage) continue
        const j = i * 4
        const old = before ?? tile
        const alpha = old.base[j + 3] / 255
        const oldHeight = old.heights[i]
        if (scrape && !oldHeight) continue
        const rim = clamp(1 - Math.abs(d - 0.88) / 0.12)
        const lane = clamp(0.5 - 0.5 * across) * (bundles - 1)
        const l = Math.min(bundles - 2, Math.floor(lane)),
          fraction = lane - l
        const a0 = a.bundles[l],
          a1 = a.bundles[l + 1]
        const b0 = b.bundles[l],
          b1 = b.bundles[l + 1]
        const picked = knife
          ? mix(mix(a0.mass, a1.mass, fraction), mix(b0.mass, b1.mass, fraction), t)
          : 0
        const paint = Math.max(load, picked)
        const body = paint * (0.55 + 0.45 * pressure)
        const film = clamp(
          body * (0.94 + 1.35 * thickness) + (1 - body * thickness) * (0.46 * tooth + 0.26 * hairs),
        )
        const opacity = scrape ? 0 : coverage * film * Math.min(1, paint * 8)
        if (!scrape && !opacity) continue
        before ??= snapshot(tile)
        before.depth[i] = strength
        if (scrape) {
          const cut = coverage * clamp(0.47 + pressure * 0.64 - 0.18 * tooth - 0.44 * rim)
          heights[i] = Math.round(oldHeight * (1 - cut))
          base[j + 3] = alpha * (1 - cut) * 255
          if (!base[j + 3]) {
            heights[i] = wet[i] = 0
            base[j] = base[j + 1] = base[j + 2] = 0
          }
        } else {
          // The knife planes off high spots and pushes the bead to its lip.
          // The tube leaves a continuous round cord with a glossy crown.
          const profile = tube
            ? (0.17 + Math.sqrt(Math.max(0, 1 - d * d))) * 2.3
            : knife
              ? 0.41 + 0.13 * across + 0.75 * rim + 0.025 * grain
              : 0.78 + 0.22 * (1 - d * d) + 0.49 * ridge + 0.24 * rim
          const raised = body * volume * profile + 0.052 * tooth
          const flattened = knife ? 0.91 : tube ? 0.05 : 0.3
          const prior = oldHeight * (1 - flattened * opacity * before.wet[i])
          heights[i] = Math.min(
            65535,
            Math.max(1, Math.round(prior + unit * coverage * Math.max(0.012, raised))),
          )
          const under = alpha * (1 - opacity)
          const out = opacity + under
          for (let c = 0; c < 3; c++) {
            const pigment =
              knife && !load
                ? mix(
                    mix(a0.color[c] * a0.mass, a1.color[c] * a1.mass, fraction),
                    mix(b0.color[c] * b0.mass, b1.color[c] * b1.mass, fraction),
                    t,
                  ) / picked
                : mix(
                    mix(a0.color[c], a1.color[c], fraction),
                    mix(b0.color[c], b1.color[c], fraction),
                    t,
                  )
            base[j + c] = (before.base[j + c] * under + pigment * opacity) / out
          }
          base[j + 3] = out * 255
          wet[i] = 1
          if (!base[j + 3]) heights[i] = wet[i] = 0
        }
        edges |= 16
        if (x === left) edges |= 1
        if (x === left + side - 1) edges |= 2
        if (y === top) edges |= 4
        if (y === top + side - 1) edges |= 8
      }
    }
    if (!edges) return
    dirty.add(tile)
    if (edges & 1) neighbor(left - 1, top)
    if (edges & 2) neighbor(left + side, top)
    if (edges & 4) neighbor(left, top - 1)
    if (edges & 8) neighbor(left, top + side)
  }

  function segment(point, distance) {
    const { size, scrape, tube, blade, thickness } = current
    const speed = distance ? distance / Math.max(1, point.time - last.time) : 0
    const p =
      point.p ??
      (last
        ? mix(last.p, speedPressure(0.35 + 0.65 / (1 + speed * 0.72), 0.78, current.feel.speed), 0.45)
        : 0.78)
    const r = Math.max(
      0.8,
      size * (tube ? 0.32 : 0.5) * (0.4 + 0.6 * p) * (current.taper?.scale(distance) ?? 1),
    )
    const b = { ...point, p, r, travel: (last?.travel ?? 0) + distance, load: current.load }
    const a = last || b
    if (!scrape) {
      const used = (distance || 0.36 * r) * (tube ? 1.15 : 1) * (0.4 + 0.6 * thickness)
      current.load = Math.max(0, current.load - used / (220 + size * 19))
      if (distance) b.load = current.load
    }
    b.bundles = current.carried = pickup(b, b.x - a.x, b.y - a.y, distance)
    last = b
    const margin = Math.max(a.r, b.r) * (blade ? 1.25 : 1.15) + 1
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - margin))
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - margin))
    const x1 = Math.min(width, Math.ceil(Math.max(a.x, b.x) + margin))
    const y1 = Math.min(height, Math.ceil(Math.max(a.y, b.y) + margin))
    for (let y = y0; y < y1; y += side - (y % side)) {
      for (let x = x0; x < x1; x += side - (x % side)) {
        const tile = tileAt(x, y)
        sweep(tile, a, b, x, y, Math.min(tile.left + side, x1), Math.min(tile.top + side, y1))
      }
    }
  }

  function begin(settings, point) {
    if (current) cancel()
    current = brush(settings)
    light = lightAt(settings.light ?? 315)
    last = null
    segment(point, 0)
    flush()
  }

  function move(point) {
    if (!current) return
    const a = last
    const distance = Math.hypot(point.x - a.x, point.y - a.y)
    if (!distance) return
    // The first movement supplies the orientation of the initial bristles.
    if (!a.travel) for (const prior of changes.values()) prior.depth.fill(0)
    const steps = Math.ceil(
      distance / Math.min(current.taper?.step ?? Infinity, Math.max(5, current.size * 0.28)),
    )
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      segment(
        {
          x: mix(a.x, point.x, t),
          y: mix(a.y, point.y, t),
          time: mix(a.time, point.time, t),
          p: point.p == null ? null : mix(a.p, point.p, t),
        },
        distance / steps,
      )
    }
    flush()
  }

  function end(onTile) {
    if (!current) return
    const load = current.load
    current = null
    for (const tile of changes.keys()) {
      invalidate(tile)
      onTile?.(tile.left, tile.top)
    }
    changes.clear()
    return load
  }

  function cancel() {
    for (const [tile, old] of changes) {
      tile.image.data.set(old.display)
      tile.base = old.base
      tile.wet = old.wet
      tile.heights = old.heights
      tile.normals = null
      ctx.putImageData(tile.image, tile.left, tile.top)
    }
    changes.clear()
    dirty.clear()
    current = null
  }

  function dry() {
    for (const tile of tiles.values()) tile.wet.fill(0)
    relief.clear()
  }

  // Lighting changes the displayed PNG but not the relief data. Avoid
  // encoding every relief tile again when moving the light around the work.
  function invalidate({ left, top }) {
    relief.delete(left - (left % 192) + ',' + (top - (top % 192)))
  }

  // Invalidate oil under a pass of a different medium. Working tiles are
  // 64px; retained neighbors will resample their edge normals next time.
  function clearRegion(x, y, w, h, changedOnly = false) {
    for (let j = y; j < y + h; j += side - (j % side)) {
      for (let i = x; i < x + w; i += side - (i % side)) {
        const tile = tileAt(i, j, false)
        if (!tile) continue
        invalidate(tile)
        const { left, top } = tile
        if (!changedOnly && x <= left && y <= top && x + w >= left + side && y + h >= top + side) {
          tiles.delete(tile.key)
        } else {
          const pixels = ctx.getImageData(left, top, side, side)
          for (let v = j; v < Math.min(y + h, top + side); v++) {
            const start = (v - top) * side + i - left
            const stop = start + Math.min(x + w, left + side) - i
            for (let p = start; p < stop; p++) {
              const offset = 4 * p
              if (changedOnly && samePixel(tile.image.data, pixels.data, offset)) continue
              tile.wet[p] = tile.heights[p] = 0
              tile.base.set(pixels.data.subarray(offset, offset + 4), offset)
            }
          }
          tile.image = pixels
        }
      }
    }
    for (let j = y - side; j < y + h + side; j += side) {
      for (let i = x - side; i < x + w + side; i += side) {
        const tile = tileAt(i, j, false)
        if (tile) tile.normals = null
      }
    }
  }

  // Canvas round trips quantize partially transparent colors. Compare in
  // premultiplied space to avoid flattening untouched translucent edges.
  function samePixel(a, b, i) {
    if (a[i + 3] !== b[i + 3]) return false
    const alpha = a[i + 3] / 255
    for (let c = 0; c < 3; c++)
      if (Math.round(a[i + c] * alpha) !== Math.round(b[i + c] * alpha)) return false
    return true
  }

  function scratch(w, h) {
    const result = canvas.ownerDocument.createElement('canvas')
    result.width = w
    result.height = h
    return result
  }

  // A lossless opaque PNG avoids RGB rounding in premultiplied image decoders.
  // The visible artwork supplies alpha. Left half holds unlit RGB, right
  // half holds a 16-bit relief field and the wet state.
  function saveTile(x, y, w, h, encode) {
    const standard =
      !(x % 192 || y % 192) && w === Math.min(width - x, 192) && h === Math.min(height - y, 192)
    const key = x + ',' + y
    if (standard && relief.has(key)) return relief.get(key)
    const buffer = encode ? null : scratch(w * 2, h)
    const g = buffer?.getContext('2d')
    const image = g?.createImageData(w * 2, h)
    const data = image?.data ?? new Uint8ClampedArray(w * h * 8)
    let used = false
    for (let v = 0; v < h; v++) {
      for (let u = 0; u < w; u++) {
        const tile = tileAt(x + u, y + v, false)
        const i = ((y + v) % side) * side + ((x + u) % side)
        const height = tile?.heights[i]
        if (!height) continue
        used = true
        const j = 4 * (v * w * 2 + u),
          k = j + 4 * w
        data[j] = tile.base[4 * i]
        data[j + 1] = tile.base[4 * i + 1]
        data[j + 2] = tile.base[4 * i + 2]
        data[j + 3] = data[k + 3] = 255
        data[k] = height >>> 8
        data[k + 1] = height & 255
        data[k + 2] = tile.wet[i] * 255
      }
    }
    if (!used) return
    if (!encode) g.putImageData(image, 0, 0)
    const url = encode ? encode(data, w * 2, h) : buffer.toDataURL()
    if (standard) relief.set(key, url)
    return url
  }

  function restoreTile(x, y, image) {
    const w = (image.naturalWidth ?? image.width) / 2
    const h = image.naturalHeight ?? image.height
    if (!Number.isInteger(w) || !w || !h || w > 192 || h > 192) return
    relief.delete(x + ',' + y)
    const g = scratch(w * 2, h).getContext('2d')
    g.drawImage(image, 0, 0)
    const data = g.getImageData(0, 0, w * 2, h).data
    for (let v = 0; v < h; v++) {
      for (let u = 0; u < w; u++) {
        const j = 4 * (v * w * 2 + u),
          k = j + 4 * w
        const height = data[k] * 256 + data[k + 1]
        if (!height) continue
        const tile = tileAt(x + u, y + v)
        const i = ((y + v) % side) * side + ((x + u) % side)
        if (!tile || !tile.base[4 * i + 3]) continue
        tile.heights[i] = height
        tile.wet[i] = data[k + 2] ? 1 : 0
        tile.base[4 * i] = data[j]
        tile.base[4 * i + 1] = data[j + 1]
        tile.base[4 * i + 2] = data[j + 2]
      }
    }
  }
  return { begin, move, end, cancel, dry, relight, saveTile, restoreTile, clearRegion }
}
