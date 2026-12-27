import { build } from 'vite'
import { buildStandalone } from './standalone.mjs'
import { verifyWeb } from './verify.mjs'

const target = process.argv[2] ?? 'all'
if (!['all', 'web', 'offline'].includes(target)) throw Error('Unknown build target ' + target)

// The web build empties dist. Finish and verify it before writing Hydraw.html.
const options = { configLoader: 'native', logLevel: 'warn', build: { reportCompressedSize: false } }
if (target !== 'offline') {
  await build(options)
  await verifyWeb()
}
if (target !== 'web') await buildStandalone(options)
