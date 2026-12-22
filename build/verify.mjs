import assert from 'node:assert/strict'
import { readFile, access } from 'node:fs/promises'
import { join } from 'node:path'

const manifest = JSON.parse(await readFile('dist/manifest.json', 'utf8'))
const entry = manifest['index.html']
assert(entry?.isEntry, 'Missing studio entry')
const chunks = Object.values(manifest).filter((item) => item.file.endsWith('.js'))
const visited = new Set()
function visit(key, stack = []) {
  assert(!stack.includes(key), 'Circular static imports: ' + [...stack, key].join(' -> '))
  if (visited.has(key)) return
  const chunk = manifest[key]
  assert(chunk, 'Missing chunk ' + key)
  for (const dep of chunk.imports ?? []) visit(dep, [...stack, key])
  visited.add(key)
}
visit('index.html')
const eagerNames = new Set([...visited].map((key) => manifest[key].name))
for (const name of [
  'vendor/paper',
  'vendor/lucide',
  'scene',
  'effects',
  'ui',
  'input',
  'geometry',
  'storage',
  'panels',
  'artwork',
  'audio',
]) {
  assert(eagerNames.has(name), 'Missing feature chunk ' + name)
}
for (const key of ['src/movie/index.js', 'src/io/svg.js']) {
  assert(!visited.has(key) && entry.dynamicImports?.includes(key), 'Expected lazy entry ' + key)
}
for (const key of entry.dynamicImports) visit(key)
assert.equal(visited.size, chunks.length, 'Unreachable JS output')
const assets = new Set(
  Object.values(manifest).flatMap((f) => [f.file, ...(f.assets ?? []), ...(f.css ?? [])]),
)
await Promise.all([...assets].map((file) => access(join('dist', file))))
console.log(
  'Build verified · ' +
    chunks.length +
    ' JS modules · no static cycles · SVG and movie loaded on demand',
)
