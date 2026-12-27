import { normalizePath } from 'vite'
import { eagerDomains, lazyEntries } from './features.mjs'

// Match the app's public feature boundaries. Keep lazy entry points out of
// eager bundles even when they have imports in common with the editor.
export function featureChunk(id) {
  const path = normalizePath(id)
  if (path.includes('preload-helper')) return 'preload'
  if (path.endsWith('/src/styles/fonts.css')) return 'fonts'
  if (path.includes('/node_modules/woff2-encoder/')) return 'vendor/woff2'
  if (path.includes('/src/ui/mark.svg')) return 'ui'
  if (path.includes('/node_modules/paper/')) return 'vendor/paper'
  if (path.includes('/node_modules/lucide/')) return 'vendor/lucide'
  if (path.includes('/node_modules/')) return null
  const source = path.split('/src/').at(-1)
  if (!source.endsWith('.js') || !path.includes('/src/')) return null
  if (lazyEntries.has(source) || source === 'scene/art-looks.js' || source === 'ui/solid-sculpt.js')
    return null
  if (source === 'text/editor.js' || source === 'text/outlines.js') return 'input'
  if (source.startsWith('ui/panels/') || source === 'ui/inspector.js') return 'panels'
  if (source.startsWith('shared/')) return 'scene'
  const domain = source.split('/')[0]
  return eagerDomains.has(domain) ? domain : null
}

export const webOutput = {
  entryFileNames: 'assets/js/studio-[hash].js',
  chunkFileNames: (chunk) =>
    normalizePath(chunk.facadeModuleId ?? '').endsWith('/movie/index.js')
      ? 'assets/js/movie-[hash].js'
      : 'assets/js/[name]-[hash].js',
  assetFileNames: (asset) => {
    const name = asset.names[0] ?? ''
    if (name.endsWith('.woff2')) return 'assets/fonts/[name]-[hash][extname]'
    if (name.endsWith('.css')) return 'assets/css/[name]-[hash][extname]'
    return 'assets/media/[name]-[hash][extname]'
  },
  codeSplitting: {
    includeDependenciesRecursively: false,
    groups: [{ name: featureChunk, debugName: 'hydraw-features' }],
  },
}
