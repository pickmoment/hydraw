import test from 'node:test'
import assert from 'node:assert/strict'
import { eagerChunks, lazyEntries } from '../build/features.mjs'
import { inspectManifest } from '../build/verify.mjs'

function studio() {
  const imports = [...eagerChunks]
  const manifest = {
    'index.html': { isEntry: true, file: 'studio.js', imports, css: ['base.css'] },
  }
  for (const name of imports) manifest[name] = { name, file: name + '.js' }
  // Dynamic imports may be owned by a statically imported editor module.
  manifest.ui.dynamicImports = [...lazyEntries].map((source) => 'src/' + source)
  for (const key of manifest.ui.dynamicImports) manifest[key] = { file: key, css: [key + '.css'] }
  return manifest
}

test('build inspection distinguishes initial assets from shared lazy dependencies', () => {
  const manifest = studio()
  manifest.poses = { file: 'poses.js' }
  manifest['src/ui/figure.js'].imports = ['poses']
  manifest['src/ui/solid.js'].imports = ['poses']
  const { eager, eagerCSS } = inspectManifest(manifest)
  assert.ok(!eager.includes(manifest.poses))
  assert.deepEqual([...eagerCSS], ['base.css'])
  manifest.ui.imports = ['src/ui/figure.js']
  assert.throws(() => inspectManifest(manifest), /Expected lazy entry src\/ui\/figure/)
})

test('build inspection rejects a model stylesheet loaded by the editor', () => {
  const manifest = studio()
  manifest.ui.css = manifest['src/ui/solid.js'].css
  assert.throws(() => inspectManifest(manifest), /Expected lazy CSS for src\/ui\/solid/)
})

test('build inspection checks nested dynamic imports for static cycles', () => {
  const manifest = studio()
  manifest['src/ui/solid.js'].dynamicImports = ['detail']
  manifest.detail = { file: 'detail.js', imports: ['detail'] }
  assert.throws(() => inspectManifest(manifest), /Circular static imports/)
})
