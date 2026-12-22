import { defineConfig } from 'vite'
import { webOutput } from './build/chunks.mjs'
import { notices } from './build/notices.mjs'

export default defineConfig(({ mode }) => {
  const offline = mode === 'offline'
  return {
    base: './',
    // The editor uses paths and SVG import only. Omit the PaperScript compiler.
    resolve: { alias: [{ find: /^paper$/, replacement: 'paper/dist/paper-core.js' }] },
    build: offline
      ? {
          write: false,
          assetsInlineLimit: Infinity,
          cssCodeSplit: false,
          modulePreload: false,
          rolldownOptions: { output: { codeSplitting: false } },
        }
      : {
          manifest: 'manifest.json',
          rolldownOptions: { output: webOutput },
        },
    plugins: offline
      ? []
      : [
          {
            name: 'hydraw-notices',
            apply: 'build',
            generateBundle() {
              this.emitFile({ type: 'asset', fileName: 'THIRD-PARTY-NOTICES.txt', source: notices })
            },
          },
        ],
  }
})
