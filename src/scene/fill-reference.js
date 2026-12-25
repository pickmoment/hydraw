// Visibility affects the boundary. A lock protects the source from edits,
// but still lets the user trace its lines onto a different layer.
export function exclusionReason(layer) {
  if (!layer.visible) return '숨김'
  if (layer.opacity <= 0) return '투명'
  if (layer.clip) return '클리핑'
  return ''
}

export function resolveFillReference({ layers }, destination, { mode, ids }, boundary) {
  const selected = layers.filter((layer) => {
    switch (mode) {
      case 'all':
        return true
      case 'current':
        return layer.id === destination.id
      case 'custom':
        return ids.has(layer.id)
      default:
        return false
    }
  })
  const references = selected.filter((layer) => !exclusionReason(layer))
  const dividers = boundary === 'art' ? undefined : references.flatMap((layer) => layer.dividers ?? [])
  const sources =
    boundary === 'sketch'
      ? []
      : references.map((layer) =>
          layer.items?.some((item) => item.raster)
            ? { ...layer, items: layer.items.filter((item) => !item.raster) }
            : layer,
        )
  let warning = ''
  if (mode === 'custom' && !selected.length) warning = '참조할 레이어를 하나 이상 선택하세요.'
  else if (!references.length)
    warning = '참조할 수 있는 레이어가 없어요. 표시 상태와 클리핑을 확인하세요.'
  else if (boundary === 'sketch' && !dividers.length)
    warning = '참조 범위에 밑그림이 없어요. 레이어나 채색 경계를 바꿔 주세요.'
  else if (!dividers?.length && mode !== 'all' && sources.every((layer) => layer.items?.length === 0))
    warning = '참조할 레이어가 비어 있어요. 선을 그리거나 참조 범위를 바꿔 주세요.'
  return { sources, mode, dividers, references, warning }
}
