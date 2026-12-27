import { build } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { notices } from './notices.mjs'

export async function buildStandalone(options = { logLevel: 'warn' }) {
  const { output } = await build({ ...options, mode: 'offline' })
  const entry = output.find((f) => f.type === 'chunk' && f.isEntry)
  const style = output.find((f) => f.fileName.endsWith('.css'))
  const page = output.find((f) => f.fileName === 'index.html')
  const favicon = output.find((f) => f.fileName.endsWith('.svg'))
  if (!entry || !style || !page || !favicon || output.length !== 4)
    throw Error('Unexpected assets in the offline studio')

  // Inline the generated assets, not the source entry. Vite has resolved the
  // complete import graph, module references, icons and font URLs by this point.
  const html = page.source
    .replace(/<link\b[^>]*rel="manifest"[^>]*>/, '')
    .replace(
      './' + favicon.fileName,
      'data:image/svg+xml;base64,' + Buffer.from(favicon.source).toString('base64'),
    )
    .replace(/<script\b[^>]*\bsrc="[^"]+"[^>]*><\/script>/, '')
    .replace(/<link\b[^>]*rel="stylesheet"[^>]*>/, () => '<style>' + style.source + '</style>')
    .replace(
      '</body>',
      () =>
        '<script type="module">' +
        entry.code.replaceAll('</script', '<\\/script') +
        '</script>\n<!--\n' +
        notices.replaceAll('--', '—') +
        '\n-->\n</body>',
    )
  if (
    !html.includes('<style>') ||
    html.includes(entry.fileName) ||
    html.includes(style.fileName) ||
    /url\(["']?(?:\.\.?\/|\/)/.test(style.source)
  )
    throw Error('Offline HTML still references external assets')
  await mkdir('dist', { recursive: true })
  await writeFile('dist/Hydraw.html', html)
  console.log('Offline HTML ready · ' + (Buffer.byteLength(html) / 1048576).toFixed(1) + ' MiB')
}

if (import.meta.main) await buildStandalone()
