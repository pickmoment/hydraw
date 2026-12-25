export const layerVisible = (layer) => !!layer.visible && layer.opacity > 0
export const layerEditable = (layer, pin) =>
  layerVisible(layer) && !layer.locked && (!pin || pin === layer.id)

// The first unclipped layer below a run supplies its mask, even when hidden.
export function clippingBaseBelow(layers, index) {
  while (index > 0) {
    const candidate = layers[--index]
    if (!candidate.clip) return candidate
  }
}

export function visiblePaintLayers(layers) {
  let hasBase = false
  return layers.filter((layer) => {
    const painted = layerVisible(layer) && layer.items.length > 0
    if (!layer.clip) hasBase = painted
    return painted && hasBase
  })
}

export function groupPath(item) {
  if (!Array.isArray(item?.groups)) return []
  const ids = item.groups.filter((id) => typeof id === 'string' && /^[\w-]+$/.test(id))
  return [...new Set(ids.reverse())].reverse()
}

export function groupAncestors(node) {
  const groups = []
  for (let parent = node.parent; parent.type === 'group'; parent = parent.parent) groups.push(parent)
  return groups
}

export function writeGroups(item, groups) {
  if (!groups.length) delete item.groups
  else if (
    !Array.isArray(item.groups) ||
    groups.length !== item.groups.length ||
    groups.some((id, index) => id !== item.groups[index])
  )
    item.groups = groups
}

export const membersOf = (node) => node.members ?? [node]

// Layers keep their painter order. Cross-layer groups sit under the document,
// while each layer's objects still refer to the same nodes in that tree.
export function sceneHierarchy(doc, { pin } = {}) {
  const layers = [],
    objects = [],
    byId = new Map(),
    layerNodes = new Map()
  const hierarchy = { type: 'document', children: [], layers, objects, byId, roots: [] }
  const root = { children: [] },
    paths = new Map([[root, new Map()]]),
    groups = [],
    seen = new Set(),
    conflicts = new Set()

  for (const layer of doc.layers) {
    const entry = {
      type: 'layer',
      layer,
      parent: hierarchy,
      children: [],
      objects: [],
      visible: layerVisible(layer),
      editable: layerEditable(layer, pin),
    }
    layers.push(entry)
    hierarchy.children.push(entry)
    layerNodes.set(layer, entry)
    for (const item of layer.items) {
      const object = { type: 'object', item, layer, editable: entry.editable }
      objects.push(object)
      entry.objects.push(object)
      byId.set(item.id, object)
      let parent = root
      for (const id of groupPath(item).reverse()) {
        const siblings = paths.get(parent)
        let group = siblings.get(id)
        if (!group) {
          group = { type: 'group', id, layer: null, children: [], members: [] }
          siblings.set(id, group)
          paths.set(group, new Map())
          parent.children.push(group)
          groups.push(group)
          if (seen.has(id)) conflicts.add(id)
          seen.add(id)
        }
        group.members.push(object)
        parent = group
      }
      parent.children.push(object)
    }
  }

  // An ID with multiple parent paths is ambiguous. Lift its children, and
  // collapse groups with only one child after an object or layer disappears.
  const collapsed = new Map()
  const childrenOf = (parent) => parent.children.flatMap((node) => collapsed.get(node) ?? node)
  for (const group of groups.reverse()) {
    group.children = childrenOf(group)
    if (conflicts.has(group.id) || group.children.length < 2) {
      collapsed.set(group, group.children)
      continue
    }
    group.editable = group.children.every((child) => child.editable)
    const layer = group.children[0].layer
    if (layer && group.children.every((child) => child.layer === layer)) group.layer = layer
    for (const child of group.children) child.parent = group
  }
  hierarchy.roots = childrenOf(root)
  for (const node of hierarchy.roots) {
    node.parent = layerNodes.get(node.layer) ?? hierarchy
    node.parent.children.push(node)
    for (const object of membersOf(node)) object.root = node
  }
  return hierarchy
}

export function pruneGroups(doc, hierarchy = sceneHierarchy(doc)) {
  for (const node of hierarchy.objects)
    writeGroups(
      node.item,
      groupAncestors(node).map((group) => group.id),
    )
}
