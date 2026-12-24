import { groupPath, pruneGroups, writeGroups } from '../../scene/hierarchy.js'

export function duplicateLayers(doc, selected) {
  const groups = new Map()
  const copies = []
  doc.layers = doc.layers.flatMap((source) => {
    if (!selected.has(source.id)) return [source]
    const copy = structuredClone(source)
    copy.id = crypto.randomUUID()
    copy.name = `${source.name} 복사본`
    copy.role = 'custom'
    for (const item of copy.items) {
      item.id = crypto.randomUUID()
      writeGroups(
        item,
        groupPath(item).map((group) => {
          if (!groups.has(group)) groups.set(group, crypto.randomUUID())
          return groups.get(group)
        }),
      )
    }
    copies.push(copy)
    return [source, copy]
  })
  pruneGroups({ layers: copies })
  return copies
}

export function moveLayer(layers, sourceId, targetId, above) {
  if (sourceId === targetId) return false
  const source = layers.findIndex((layer) => layer.id === sourceId)
  const target = layers.findIndex((layer) => layer.id === targetId)
  if (source < 0 || target < 0) return false
  const destination = target + Number(above) - Number(source < target)
  if (destination === source) return false
  const [layer] = layers.splice(source, 1)
  layers.splice(destination, 0, layer)
  return true
}
