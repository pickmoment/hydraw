import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { eagerChunks, lazyEditors, lazyEntries } from './features.mjs'

export function inspectManifest(manifest) {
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
  const eager = [...visited].map((key) => manifest[key])
  const eagerNames = new Set(eager.map((chunk) => chunk.name))
  const eagerCSS = new Set(eager.flatMap((chunk) => chunk.css ?? []))
  const dynamic = new Set(eager.flatMap((chunk) => chunk.dynamicImports ?? []))
  for (const name of eagerChunks) {
    assert(eagerNames.has(name), 'Missing feature chunk ' + name)
  }
  for (const source of lazyEntries) {
    const key = 'src/' + source
    assert(!visited.has(key) && dynamic.has(key), 'Expected lazy entry ' + key)
    if (lazyEditors.has(source)) {
      const styles = manifest[key]?.css
      assert(
        styles?.some((file) => !eagerCSS.has(file)),
        'Expected lazy CSS for ' + key,
      )
    }
  }
  for (const key of visited) {
    for (const lazy of manifest[key].dynamicImports ?? []) visit(lazy)
  }
  assert.equal(visited.size, chunks.length, 'Unreachable JS output')
  return { chunks, eager, eagerCSS }
}

export async function verifyWeb() {
  const manifest = JSON.parse(await readFile('dist/manifest.json', 'utf8'))
  const { chunks, eager, eagerCSS } = inspectManifest(manifest)
  const assets = new Set(
    Object.values(manifest).flatMap((f) => [f.file, ...(f.assets ?? []), ...(f.css ?? [])]),
  )
  const sizes = new Map(
    await Promise.all([...assets].map(async (file) => [file, (await stat(join('dist', file))).size])),
  )
  const kib = (files) => ([...files].reduce((sum, file) => sum + sizes.get(file), 0) / 1024).toFixed(1)
  console.log(
    `Build verified · ${chunks.length} JS modules · no static cycles · ${lazyEntries.size} lazy entries`,
  )
  console.log(
    `Initial load · ${kib(eager.map((chunk) => chunk.file))} KiB JS · ${kib(eagerCSS)} KiB CSS (uncompressed)`,
  )
}

if (import.meta.main) await verifyWeb()
