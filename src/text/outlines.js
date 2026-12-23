import { fontSources } from './fonts.js'

export async function outlineText(spec) {
  const value = spec.value.normalize('NFC').replaceAll('\r\n', '\n').replaceAll('\t', '    ')
  const [{ layoutText }, sources] = await Promise.all([
    import('./layout.js'),
    fontSources(spec.fontId, value.replaceAll('\n', ''), spec.weight),
  ])
  return layoutText({ ...spec, value }, sources)
}
