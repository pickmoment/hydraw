import { tileDelta, restoreTileDelta } from './tile-png.js'

// Only an explicit third element enables references. A null in one of these
// fields means reuse the corresponding immutable value from that revision.
const shared = ['d', 'spine', 'points', 'raster', 'relief']
const image = (key) => key === 'raster' || key === 'relief'
const compatible = (a, b) =>
  a.wash &&
  b.wash &&
  a.rasterWidth === b.rasterWidth &&
  a.rasterHeight === b.rasterHeight &&
  a.rasterWidth <= 192 &&
  a.rasterHeight <= 192
const width = (item, key) => item.rasterWidth * (key === 'relief' ? 2 : 1)

export function packRevision(ref, item, baseRef, base, encoded) {
  if (!base) return [ref, item]
  let packed
  for (const key of shared) {
    const value = item[key]
    if (!value || !base[key]) continue
    if (value === base[key]) {
      if (key === 'points' ? value.length < 3 : value.length < 64) continue
      packed ??= { ...item }
      packed[key] = null
    } else if (image(key) && compatible(item, base)) {
      const delta = encoded
        ? encoded[key]
        : tileDelta(base[key], value, width(item, key), item.rasterHeight)
      if (delta && typeof delta === 'object') {
        packed ??= { ...item }
        packed[key] = { xor: delta.xor, check: delta.check }
      }
    }
  }
  return packed ? [ref, packed, baseRef] : [ref, item]
}

export function expandRevision(pair, items) {
  if (pair.length === 2) return pair[1]
  const [, fields, baseRef] = pair
  const base = items.get(baseRef)
  if (pair.length !== 3 || !base || fields?.id !== base.id)
    throw Error('도형의 이전 편집 기록을 확인해 주세요.')
  const item = { ...fields }
  let used = false
  for (const key of shared) {
    if (item[key] === null && base[key] !== undefined) {
      item[key] = base[key]
      used = true
    } else if (image(key) && item[key] && typeof item[key] === 'object' && compatible(item, base)) {
      item[key] = restoreTileDelta(base[key], item[key], width(base, key), base.rasterHeight)
      used = true
    }
  }
  if (!used) throw Error('도형의 변경 내용을 확인해 주세요.')
  return item
}
