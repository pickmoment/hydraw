import { validParts } from '../scene/part-groups.js'

const prefix = 'hydraw-sketch-element-'
const format = 'hydraw-parts'
const validKey = (key) => typeof key === 'string' && /^[\w-]+$/.test(key)

// Each divider is one contour. Reject invalid command arity, additional moves,
// non-finite numbers and markup before paths reach either SVG or the editor.
const arity = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 }
function validContour(d) {
  if (typeof d !== 'string' || !d.startsWith('M')) return false
  const token = /([MLHVCSQTAZ])|([-+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/iy
  let command,
    count = 0,
    drawn = false
  for (let i = 0; i < d.length;) {
    token.lastIndex = i
    const match = token.exec(d)
    if (!match) return false
    if (match[1]) {
      if (i && (!count || count % arity[command])) return false
      command = match[1].toUpperCase()
      if (command === 'M' && i) return false
      if (command === 'Z') return drawn && !d.slice(token.lastIndex).trim()
      count = 0
    } else {
      if (!Number.isFinite(Number(match[2]))) return false
      if (command === 'A' && [3, 4].includes(count % 7) && !/^[01]$/.test(match[2])) return false
      if (command !== 'M' || count >= 2) drawn = true
      count++
    }
    i = token.lastIndex
    while (/\s/.test(d[i])) i++
    if (d[i] === ',') {
      if (!count) return false
      i++
      while (/\s/.test(d[i])) i++
      if (!/[-+.\d]/.test(d[i])) return false
    }
  }
  return drawn && count > 0 && count % arity[command] === 0
}

function validated({ name, category = '미분류', tags = '', size, dividers, groups, created }) {
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 60 ||
    typeof category !== 'string' ||
    !category.trim() ||
    category.length > 40 ||
    typeof tags !== 'string' ||
    tags.length > 160 ||
    !Number.isFinite(created) ||
    ![size?.width, size?.height].every((n) => Number.isFinite(n) && n >= 1) ||
    !Array.isArray(dividers) ||
    !dividers.length ||
    !dividers.every(validContour) ||
    (groups !== undefined &&
      (!validParts(groups, dividers.length) ||
        groups.flatMap((part) => part.indices).length !== dividers.length))
  )
    throw new Error('Invalid saved sketch element')
  return {
    name,
    category,
    tags,
    size: { width: size.width, height: size.height },
    dividers,
    ...(groups && { groups: groups.map(({ source, indices }) => ({ source, indices })) }),
    created,
  }
}

export function readSketchElement(key) {
  if (!validKey(key)) throw new Error('Invalid part key')
  const entry = JSON.parse(localStorage.getItem(prefix + key))
  return entry && { key, ...validated(entry) }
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
  const key = crypto.randomUUID()
  const data = validated({ ...sketch, name, created: Date.now() })
  localStorage.setItem(prefix + key, JSON.stringify(data))
  return { key, ...data }
}

export function removeSketchElement(key) {
  localStorage.removeItem(prefix + key)
}

export function exportSketchElements() {
  return JSON.stringify({ format, version: 1, parts: listSketchElements() })
}

export function importSketchElements(json) {
  const data = JSON.parse(json)
  if (data?.format !== format || data.version !== 1 || !Array.isArray(data.parts))
    throw new Error('Invalid part library')

  // Validate the entire file before writing. Reuse IDs across devices, but
  // never overwrite local edits or duplicate an unchanged part on re-import.
  const seen = new Set()
  const pending = new Map()
  let savedValues
  for (const entry of data.parts) {
    let { key } = entry
    if (!validKey(key) || seen.has(key)) throw new Error('Invalid part key')
    seen.add(key)
    const value = JSON.stringify(validated(entry))
    if (localStorage.getItem(prefix + key) !== null) {
      savedValues ??= new Set(listSketchElements().map(({ key, ...part }) => JSON.stringify(part)))
      if (savedValues.has(value)) continue
      key = crypto.randomUUID()
    }
    pending.set(key, value)
  }
  const written = []
  try {
    for (const [key, value] of pending) {
      localStorage.setItem(prefix + key, value)
      written.push(key)
    }
  } catch (error) {
    for (const key of written) removeSketchElement(key)
    throw error
  }
  return written.length
}
