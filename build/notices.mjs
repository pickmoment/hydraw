import { readFile } from 'node:fs/promises'
const licenses = await Promise.all(
  [
    'paper/LICENSE.txt',
    'lucide/LICENSE',
    'gifenc/LICENSE.md',
    'fflate/LICENSE',
    '@fontsource-variable/nunito/LICENSE',
    '@fontsource-variable/noto-sans-kr/LICENSE',
    'woff2-encoder/LICENSE',
    '@swc/helpers/LICENSE',
    'base64-js/LICENSE',
    'clone/LICENSE',
    'fast-deep-equal/LICENSE',
    'restructure/LICENSE',
    'tiny-inflate/LICENSE',
    'unicode-properties/LICENSE',
    'unicode-trie/LICENSE',
    'pako/LICENSE',
  ].map(async (file) => file + '\n\n' + (await readFile('node_modules/' + file, 'utf8'))),
)
// These npm packages declare MIT in their READMEs without shipping a license file.
const mit = await readFile('node_modules/woff2-encoder/LICENSE', 'utf8')
licenses.push(`fontkit, brotli, dfa · Copyright (c) Devon Govett
Google WOFF2 · Copyright (c) 2013-2015 Google Inc. All Rights Reserved.
Brotli · Copyright (c) 2009, 2010, 2013-2016 by the Brotli Authors.

MIT License

${mit.slice(mit.indexOf('Permission is hereby granted'))}`)
export const notices = licenses.join('\n\n')
