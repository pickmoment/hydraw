const prefix = 'hydraw-sketch-element-'

export function readSketchElement(key) {
  const entry = JSON.parse(localStorage.getItem(prefix + key))
  if (!entry) return null
  const { name, size, dividers, created } = entry
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    !Number.isFinite(created) ||
    ![size?.width, size?.height].every((n) => Number.isFinite(n) && n >= 1) ||
    !Array.isArray(dividers) ||
    !dividers.length ||
    !dividers.every((d) => typeof d === 'string' && /^M[lhvcsqtazLHVCSQTAZ0-9eE +.,\s-]+$/.test(d))
  )
    throw new Error('Invalid saved sketch element')
  return { key, name, size, dividers, created }
}

export function listSketchElements() {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(prefix))
    .map((key) => {
      // A damaged entry must not make the other saved elements inaccessible.
      try {
        return readSketchElement(key.slice(prefix.length))
      } catch {
        return null
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.created - a.created)
}

export function saveSketchElement(name, sketch) {
  localStorage.setItem(
    prefix + crypto.randomUUID(),
    JSON.stringify({ name, ...sketch, created: Date.now() }),
  )
}

export function removeSketchElement(key) {
  localStorage.removeItem(prefix + key)
}
