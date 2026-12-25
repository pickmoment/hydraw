export function withoutWorkOnlyPhotos(doc, excluded) {
  const omitted = (item) => item.workOnly || excluded?.has(item.id)
  const layers = doc.layers.map((layer) =>
    layer.items.some(omitted)
      ? { ...layer, items: layer.items.filter((item) => !omitted(item)) }
      : layer,
  )
  // Keep the layer order and clipping bases, even when a photo was the only item.
  return { ...doc, layers }
}
