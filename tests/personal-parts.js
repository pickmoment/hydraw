// Small personal library used to exercise placement and legacy group metadata.
function makePart(key, name, width, height, dividers, groups, category = '인물') {
  return {
    key,
    name,
    category,
    size: { width, height },
    dividers,
    groups: groups ?? [{ source: key, indices: dividers.map((_, i) => i) }],
    created: 100,
  }
}

export const parts = [
  makePart('ch-egg', '달걀형 얼굴', 270, 300, [
    'M135 0C220 0 270 55 270 135S210 300 135 300S0 215 0 135S50 0 135 0Z',
  ]),
  makePart('ch-dots', '눈', 120, 20, ['M0 0H20V20H0Z', 'M100 0H120V20H100Z']),
  makePart('ch-gentle', '미소', 120, 25, [
    'M0 10Q10 -10 20 10',
    'M100 10Q110 -10 120 10',
    'M0 25H20',
    'M100 25H120',
  ]),
  makePart('ch-love', '눈 한 쌍', 150, 40, ['M0 0H40V40H0Z', 'M110 0H150V40H110Z']),
  makePart('w-petal', '꽃잎', 60, 90, ['M0 0H60L30 90Z'], undefined, '자연'),
  makePart(
    'composite',
    '조립한 부품',
    120,
    160,
    ['M0 0H120V160H0Z', 'M25 40H40', 'M80 40H95'],
    [
      { source: 'old-frame', indices: [0] },
      { source: 'custom', indices: [1, 2] },
    ],
    '소품',
  ),
]

export const findPart = (key) => parts.find((p) => p.key === key)

export async function importParts(page) {
  const lib = page.locator('#part-library')
  await lib.locator('input[type=file]').setInputFiles({
    name: 'my-parts.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'hydraw-parts', version: 1, parts })),
  })
  await lib.locator('[data-part-id=personal-ch-egg]').waitFor()
}
