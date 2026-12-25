// A live pose owns a contiguous range of ordinary vector guides. Keep their
// placement separate from the projection so changing a pose preserves edits
// to the position, scale and rotation of the entire figure.
export const figureAt = (doc, index) =>
  doc.figures?.find((f) => f.start <= index && index < f.start + f.count)

export const figureIndices = (f) => Array.from({ length: f.count }, (_, i) => f.start + i)

export function selectedFigure(s) {
  const f = figureAt(s.doc, s.dividerSelection[0]?.index)
  return f && f.count === s.dividerSelection.length ? f : null
}

export function includeFigures(doc, indices) {
  if (!doc.figures?.length) return indices
  const selected = new Set(indices)
  for (const f of doc.figures) {
    const range = figureIndices(f)
    if (range.some((i) => selected.has(i))) for (const i of range) selected.add(i)
  }
  return [...selected].sort((a, b) => a - b)
}

export function constructionLines(doc) {
  if (!doc.figures?.length) return
  return new Set(doc.figures.filter((f) => f.mode !== 'outline').flatMap(figureIndices))
}

export function fillDividers(doc) {
  const guides = constructionLines(doc)
  return guides?.size ? doc.dividers.filter((_, i) => !guides.has(i)) : doc.dividers
}

export function removeDividers(doc, indices) {
  let removed = 0
  const figures = []
  const starts = new Map(doc.figures?.map((f) => [f.start, f]))
  doc.dividers = doc.dividers.filter((_, i) => {
    if (indices.has(i)) {
      removed++
      return false
    }
    const f = starts.get(i)
    if (f) figures.push({ ...f, start: i - removed })
    return true
  })
  if (figures.length) doc.figures = figures
  else delete doc.figures
}

export function replaceFigure(doc, previous, figure, paths) {
  const all = doc.dividers ?? []
  const start = previous?.start ?? all.length
  const end = start + (previous?.count ?? 0)
  const next = { ...figure, start, count: paths.length }
  doc.dividers = [...all.slice(0, start), ...paths, ...all.slice(end)]
  doc.figures = previous
    ? doc.figures.map((f) =>
        f === previous
          ? next
          : f.start < start
            ? f
            : { ...f, start: f.start + next.count - previous.count },
      )
    : [...(doc.figures ?? []), next]
  return next
}
