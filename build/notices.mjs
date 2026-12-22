import { readFile } from 'node:fs/promises'
const licenses = await Promise.all(
  [
    'paper/LICENSE.txt',
    'lucide/LICENSE',
    '@fontsource-variable/nunito/LICENSE',
    '@fontsource-variable/noto-sans-kr/LICENSE',
  ].map(async (file) => file + '\n\n' + (await readFile('node_modules/' + file, 'utf8'))),
)
export const notices = licenses.join('\n\n')
