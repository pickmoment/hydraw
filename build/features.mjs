// Shared by the bundler and the manifest checks. Paths are relative to src/.
export const eagerDomains = new Set([
  'geometry',
  'scene',
  'effects',
  'audio',
  'ui',
  'input',
  'artwork',
  'storage',
  'text',
  'watercolor',
])
export const eagerChunks = [...eagerDomains, 'panels', 'vendor/paper', 'vendor/lucide']

// These editors also own a stylesheet that must stay off the initial page.
export const lazyEditors = new Set([
  'animation/editor.js',
  'comic/index.js',
  'ui/art-looks.js',
  'ui/figure.js',
  'ui/solid.js',
])
export const lazyEntries = new Set([
  ...lazyEditors,
  'io/image-shapes.js',
  'io/svg.js',
  'movie/index.js',
  'text/layout.js',
])
