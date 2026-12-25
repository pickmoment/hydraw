// Paths stay in the existing divider list so that snapping, tracing and fill see
// the same boundaries. A group is local to its layer and owns disjoint indices.
export function partAt(layer, index) {
  return layer.parts?.find((part) => part.indices.includes(index))
}

function setParts(layer, parts) {
  if (parts.length) layer.parts = parts
  else delete layer.parts
}

export function copyParts(layer, indices) {
  const offsets = new Map(indices.map((index, i) => [index, i]))
  return (layer.parts ?? [])
    .filter((part) => part.indices.every((index) => offsets.has(index)))
    .map(({ source, indices }) => ({ source, indices: indices.map((i) => offsets.get(i)) }))
}

export function appendGuides(layer, dividers, parts = []) {
  const start = layer.dividers?.length ?? 0
  layer.dividers = (layer.dividers ?? []).concat(dividers)
  if (parts.length)
    layer.parts = [
      ...(layer.parts ?? []),
      ...parts.map(({ source, indices }) => ({ source, indices: indices.map((i) => i + start) })),
    ]
  return dividers.map((_, i) => start + i)
}

// Preserve the binding of every surviving line, including pieces split by
// section erasure. New arrays keep history snapshots independent.
export function rewriteGuides(layer, changes) {
  const mapping = []
  const paths = []
  for (const [index, d] of layer.dividers.entries()) {
    const pieces = changes.get(index) ?? [d]
    mapping.push(pieces.map((_, i) => paths.length + i))
    paths.push(...pieces)
  }
  layer.dividers = paths
  if (layer.parts)
    setParts(
      layer,
      layer.parts
        .map(({ source, indices }) => ({ source, indices: indices.flatMap((i) => mapping[i]) }))
        .filter((part) => part.indices.length),
    )
  return mapping
}

export function removeGuides(layer, indices) {
  return rewriteGuides(layer, new Map(Array.from(indices, (i) => [i, []])))
}

export function regroup(layer, indices, join) {
  const picked = new Set(indices)
  if (
    join &&
    layer.parts?.some(
      (part) => part.indices.length === picked.size && part.indices.every((i) => picked.has(i)),
    )
  )
    return
  const next = (layer.parts ?? [])
    .map(({ source, indices }) => ({ source, indices: indices.filter((i) => !picked.has(i)) }))
    .filter((part) => part.indices.length)
  if (join) next.push({ source: 'custom', indices: [...picked] })
  setParts(layer, next)
}

export function validParts(parts, length) {
  const seen = new Set()
  return (
    Array.isArray(parts) &&
    parts.every(
      (part) =>
        part &&
        typeof part.source === 'string' &&
        /^[a-zA-Z0-9_-]{1,120}$/.test(part.source) &&
        Array.isArray(part.indices) &&
        part.indices.length > 0 &&
        part.indices.every((i) => {
          if (!Number.isInteger(i) || i < 0 || i >= length || seen.has(i)) return false
          seen.add(i)
          return true
        }),
    )
  )
}
