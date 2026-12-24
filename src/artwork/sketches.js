import { oval } from './shapes.js'
import { parts } from './sketch-parts.js'

// One editable divider per contour. For an open divider, only the example
// needs the closing edge along the existing outline.
function sketch(id, name, level, colors, contours) {
  const palette = ['#ffffff', ...colors.split(' ').map((c) => '#' + c)]
  return {
    id,
    name,
    level,
    palette,
    dividers: contours.map(([, d]) => d),
    example: contours.map(([color, d, close = '']) => ({ fill: palette[color], d: d + close })),
  }
}
const ellipse = (x, y, rx, ry = rx) => oval(x, y, rx, ry).d
const gleam = (x, y, r) =>
  `M${x} ${y - r} Q${x} ${y} ${x + r * 0.75} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r * 0.75} ${y} Q${x} ${y} ${x} ${y - r}Z`
const frame = 'M150 55H1050Q1130 55 1130 135V765Q1130 845 1050 845H150Q70 845 70 765V135Q70 55 150 55Z'
const lower = 'V765Q1130 845 1050 845H150Q70 845 70 765Z'

const tulip = sketch(
  'tulip',
  '봄날의 튤립',
  '입문',
  'fff1d7 f85c60 ff9b86 bb3159 167667 70ba70 ffb72d',
  [
    [1, ellipse(600, 450, 398)],
    [5, 'M581 482V761Q600 774 619 761V482'],
    [6, 'M562 703Q405 691 336 481Q520 491 562 703Z'],
    [5, 'M636 728Q645 485 880 409Q855 659 636 728Z'],
    [
      2,
      'M600 483L581 482C443 476 405 349 418 173Q477 191 515 234Q542 171 600 128Q658 171 685 234Q723 191 782 173C795 349 757 476 619 482L600 483Z',
    ],
    [
      3,
      'M515 234Q566 286 600 365Q634 286 685 234',
      'Q723 191 782 173C795 349 757 476 619 482L600 483L581 482C443 476 405 349 418 173Q477 191 515 234Z',
    ],
    [4, 'M600 483Q556 450 600 365', 'Q634 286 685 234Q723 191 782 173C795 349 757 476 619 482L600 483Z'],
    [7, gleam(322, 336, 55)],
    [7, gleam(866, 263, 56)],
    [2, ellipse(406, 406, 17)],
    [3, ellipse(764, 706, 22)],
  ],
)

const sail = sketch(
  'sail',
  '노을 속 돛단배',
  '입문',
  'ffb284 fff1bb 3585ad 21487e fffdf0 f15549 783553 79cfce',
  [
    [1, frame],
    [2, ellipse(342, 302, 139)],
    [3, 'M70 585C280 508 433 648 613 588S922 512 1130 572', lower],
    [4, 'M70 711C257 606 514 789 759 684Q974 609 1130 699', lower],
    [5, 'M653 181L653 466H409Q560 349 653 181Z'],
    [6, 'M681 186Q845 270 885 466H681Z'],
    [7, 'M370 484H928L880 523H418Z'],
    [6, 'M653 114V165L538 139Z'],
    [5, 'M820 205Q830 160 876 164C902 97 1001 117 996 176Q1052 167 1064 205Z'],
    [2, ellipse(305, 612, 87, 13)],
    [8, ellipse(574, 771, 121, 14)],
    [8, ellipse(947, 737, 72, 12)],
  ],
)

const fox = sketch(
  'fox',
  '달잠 여우',
  '초급',
  '253568 ffc85e e46636 fba044 fff0cd 502e48 535294 bbc7ff',
  [
    [1, frame],
    [2, 'M859 111C775 245 910 350 1028 246C983 403 733 357 754 203Q767 124 859 111Z'],
    [7, ellipse(588, 772, 374, 24)],
    [3, 'M703 391Q871 329 964 487Q949 517 896 528Q810 476 708 536Q751 468 703 391Z'],
    [
      4,
      'M201 464Q241 443 255 397L238 204L399 324Q465 305 520 325L677 212L650 405Q661 435 699 464Q676 590 452 635Q237 597 201 464Z',
    ],
    [3, 'M274 269L362 337L283 375Z'],
    [3, 'M639 273L554 342L621 375Z'],
    [5, 'M201 464Q347 422 452 517Q561 421 699 464', 'Q676 590 452 635Q237 597 201 464Z'],
    [6, 'M415 557Q452 532 489 557Q452 619 415 557Z'],
    [6, 'M301 400Q342 437 383 400Q344 477 301 400Z'],
    [6, 'M522 400Q563 437 604 400Q565 477 522 400Z'],
    [
      4,
      'M1006 504C1102 686 873 764 590 728Q440 712 351 645Q498 689 644 595Q779 507 862 563Q956 621 1006 504Z',
    ],
    [5, 'M644 595L601 650L657 647L590 728', 'Q440 712 351 645Q498 689 644 595Z'],
    [2, gleam(170, 210, 47)],
    [8, gleam(450, 191, 70)],
    [2, gleam(568, 147, 30)],
    [8, gleam(1044, 390, 37)],
    [8, ellipse(169, 591, 18)],
    [2, ellipse(352, 164, 15)],
    [8, ellipse(712, 148, 15)],
    [2, ellipse(1058, 165, 14)],
  ],
)

const cottage = sketch(
  'cottage',
  '산속의 작은 집',
  '초급',
  'ffdcc1 ff825b 8b9bd6 43688b 71ba98 145d59 fff8df bc4243 ffc747',
  [
    [1, frame],
    [2, ellipse(760, 207, 93)],
    [3, 'M70 398L216 254L345 127L480 260L610 340L856 290L1130 447', lower],
    [7, 'M480 260L371 229L326 281L273 245L216 254', 'L345 127Z'],
    [5, 'M70 468Q244 321 458 426L579 339Q809 352 1130 493', lower],
    [4, 'M70 704Q250 634 460 703T850 702Q1020 651 1130 705', lower],
    [7, 'M409 543L578 401L747 543V660H409Z'],
    [8, 'M409 543H353L578 365L803 543H747', 'L578 401Z'],
    [6, 'M536 660V576C536 514 620 514 620 576V660'],
    [9, 'M439 558H501V619H439Z'],
    [9, 'M655 558H717V619H655Z'],
    [9, ellipse(578, 478, 29)],
    ...[
      [164, 439, 209],
      [325, 517, 135],
      [875, 423, 229],
      [1036, 487, 169],
    ].map(([x, y, h]) => [6, `M${x} ${y}l-53 ${h * 0.52}h24l-49 ${h * 0.48}h156l-49 -${h * 0.48}h24Z`]),
    [7, 'M136 234Q146 202 186 203Q201 145 245 170L180 234Z'],
    [7, 'M898 219Q904 180 942 181C962 125 1030 151 1021 187Q1065 179 1071 219Z'],
    ...[180, 282, 384, 818, 920, 1022].map((x, i) => [
      i % 2 ? 7 : 9,
      ellipse(x, 758 + 18 * (i % 2), 16),
    ]),
  ],
)

const whale = sketch(
  'whale',
  '별바다 고래',
  '중급',
  '182956 3274b8 6ce0de e0fcf7 ffaf83 ffd36c 444f9b',
  [
    [1, frame],
    [7, 'M70 672C316 520 412 870 749 676Q920 569 1130 615', lower],
    [2, 'M70 758Q250 666 486 762T953 726Q1045 681 1130 734', lower],
    [
      2,
      'M183 452C184 180 530 210 663 383C775 531 879 428 906 325Q798 304 808 178Q928 183 952 266Q992 159 1092 172Q1090 288 980 327C946 604 747 642 504 622Q194 593 183 452Z',
    ],
    [4, 'M183 452Q256 527 480 540Q708 568 822 493Q746 620 504 622', 'Q194 593 183 452Z'],
    [3, 'M499 429Q630 418 699 517Q555 524 499 429Z'],
    [1, ellipse(339, 394, 29)],
    [4, ellipse(348, 386, 10)],
    [5, ellipse(390, 460, 42, 20)],
    [3, 'M423 226Q334 169 318 192C269 209 257 137 308 134Q383 130 423 226Z'],
    [3, 'M451 218Q491 109 566 130C615 148 581 201 552 179Q518 163 451 218Z'],
    [4, ellipse(423, 137, 22)],
    ...[
      [140, 302, 34],
      [206, 183, 45],
      [657, 190, 51],
      [738, 291, 30],
      [1056, 465, 54],
      [997, 555, 28],
      [169, 547, 29],
      [652, 763, 21],
    ].map(([x, y, r]) => [6, gleam(x, y, r)]),
    ...[
      [136, 414, 17],
      [234, 252, 13],
      [715, 130, 14],
      [760, 366, 18],
      [837, 365, 14],
      [1024, 363, 24],
      [1071, 322, 10],
      [284, 631, 15],
      [836, 600, 15],
      [965, 782, 18],
      [389, 798, 11],
      [189, 796, 17],
    ].map(([x, y, r], i) => [i % 2 ? 4 : 3, ellipse(x, y, r)]),
  ],
)

function rosette() {
  const shapes = [
    [1, ellipse(600, 450, 408)],
    [2, ellipse(600, 450, 380)],
  ]
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6
    const point = (x, y) =>
      [600 + x * Math.cos(angle) + y * Math.sin(angle), 450 + x * Math.sin(angle) - y * Math.cos(angle)]
        .map(Math.round)
        .join(' ')
    function petal(from, to, width) {
      const mid = (from + to) / 2
      return `M${point(0, from)}Q${point(-width, mid)} ${point(0, to)}Q${point(width, mid)} ${point(0, from)}Z`
    }
    shapes.push(
      [i % 2 ? 3 : 4, petal(95, 356, 99)],
      [5, petal(143, 295, 43)],
      [
        6,
        ellipse(
          600 + 306 * Math.sin(angle + Math.PI / 12),
          450 - 306 * Math.cos(angle + Math.PI / 12),
          28,
        ),
      ],
    )
  }
  shapes.push([1, ellipse(600, 450, 81)], [6, ellipse(600, 450, 58)], [4, ellipse(600, 450, 29)])
  return shapes
}
const blossom = sketch(
  'blossom',
  '열두 잎 꽃무늬',
  '중급',
  '1d4254 187e83 ffb063 ff7366 fff4c7 f9d54b',
  rosette(),
)

const berry = sketch('berry', '딸기 한 알', '입문', 'fff0d1 f95068 357656 73bb65 fff9ec ffab37', [
  [1, ellipse(600, 450, 400)],
  [
    2,
    'M600 777C510 777 253 484 351 312Q403 286 551 265Q440 289 425 374Q532 354 600 289Q668 354 775 374Q760 289 649 265Q797 286 849 312C947 484 690 777 600 777Z',
  ],
  [
    3,
    'M551 265Q459 260 399 173Q511 155 600 253Q689 155 801 173Q741 260 649 265',
    'Q760 289 775 374Q668 354 600 289Q532 354 425 374Q440 289 551 265Z',
  ],
  [4, 'M600 224Q542 153 600 98Q658 153 600 224Z'],
  ...[
    [447, 454],
    [600, 395],
    [753, 454],
    [525, 539],
    [675, 539],
    [600, 651],
  ].map(([x, y]) => [5, ellipse(x, y, 17, 29)]),
  [6, gleam(282, 412, 54)],
  [6, gleam(914, 500, 46)],
])
const peaks = sketch(
  'peaks',
  '새벽의 호수',
  '입문',
  'f8b9a1 fff1ac 856897 fff5ec 485580 79c8ce 214862',
  [
    [1, frame],
    [2, ellipse(633, 211, 112)],
    [3, 'M70 442L274 288L389 162L512 300L648 406L840 272L913 204L1003 313L1130 407', lower],
    [4, 'M274 288L357 253L389 298L426 260L512 300', 'L389 162Z'],
    [4, 'M840 272L908 259L942 293L967 280L1003 313', 'L913 204Z'],
    [5, 'M70 520Q260 322 512 456T900 438Q1020 371 1130 454', lower],
    [6, 'M70 556H1130', lower],
    [2, ellipse(630, 602, 143, 14)],
    [4, ellipse(625, 659, 94, 12)],
    [4, ellipse(621, 712, 53, 11)],
    [7, 'M70 626Q250 647 470 845', 'H150Q70 845 70 765Z'],
    [7, 'M1130 645Q968 651 750 845', 'H1050Q1130 845 1130 765Z'],
    [4, 'M124 213Q133 176 172 177C185 133 247 132 257 179Q286 174 293 213Z'],
  ],
)
const kitten = sketch(
  'kitten',
  '복숭아 고양이',
  '초급',
  'bce3da fff7df ff9a71 43334a f48a94 ffc74d 429a88',
  [
    [1, frame],
    [
      2,
      'M243 479L262 151Q269 114 308 141L478 257Q600 218 722 257L892 141Q931 114 938 151L957 479C969 680 789 756 600 756C411 756 231 680 243 479Z',
    ],
    [3, 'M722 257Q734 369 645 396Q533 422 478 257', 'Q600 218 722 257Z'],
    [5, 'M304 194L416 275Q351 304 296 365Z'],
    [5, 'M896 194L784 275Q849 304 904 365Z'],
    ...[433, 767].flatMap((x) => [
      [4, ellipse(x, 458, 35, 47)],
      [2, ellipse(x - 9, 442, 12)],
      [5, ellipse(x, 558, 63, 31)],
    ]),
    [
      4,
      'M559 513Q600 493 641 513Q633 539 610 550Q619 588 671 560Q648 614 600 575Q552 614 529 560Q581 588 590 550Q567 539 559 513Z',
    ],
    [6, gleam(160, 314, 68)],
    [6, gleam(1030, 548, 69)],
    [2, gleam(1045, 212, 44)],
    [2, gleam(223, 687, 53)],
    ...[
      [178, 497],
      [316, 754],
      [1014, 362],
      [901, 734],
      [427, 155],
      [758, 139],
    ].map(([x, y]) => [7, ellipse(x, y, 16)]),
  ],
)
const cake = sketch(
  'cake',
  '생일 케이크',
  '초급',
  'f6cada 82506c fff7e0 f55860 ffc65c 269791 9c5845 7ac4cb',
  [
    [1, frame],
    [2, ellipse(600, 775, 402, 35)],
    [7, 'M285 474V434Q285 389 330 389H870Q915 389 915 434V474V718H285Z'],
    [
      3,
      'M915 474C915 542 810 538 810 474C810 555 705 555 705 474C705 578 495 578 495 474C495 555 390 555 390 474C390 538 285 542 285 474',
      'V434Q285 389 330 389H870Q915 389 915 434Z',
    ],
    [5, 'M285 578H915', 'V718H285Z'],
    [7, 'M285 669H915', 'V718H285Z'],
    ...[423, 600, 777].flatMap((x, i) => [
      [i === 1 ? 6 : 4, `M${x - 31} 378v-136h62v136Z`],
      [5, `M${x} 223q-86 -15 0 -127q86 112 0 127Z`],
      [3, `M${x - 16} 301l32 -26v31l-32 26Z`],
    ]),
    ...[356, 456, 556, 656, 756, 856].map((x) => [4, ellipse(x, 622, 23)]),
    ...[
      [195, 247],
      [1012, 389],
      [990, 154],
      [185, 611],
    ].map(([x, y], i) => [i % 2 ? 3 : 6, gleam(x, y, 61)]),
    [8, ellipse(256, 351, 20)],
    [8, ellipse(1015, 584, 21)],
  ],
)
function wings() {
  const parts = [
    [1, frame],
    [2, ellipse(600, 430, 36, 186)],
    [2, ellipse(600, 192, 34)],
  ]
  for (const sign of [-1, 1]) {
    const point = (x, y) => `${600 + x * sign} ${y}`
    const path = (d) => d.replace(/(\d+) (\d+)/g, (_, x, y) => point(+x, y))
    parts.push(
      [2, path('M39 188Q57 121 115 98Q134 88 138 112Q133 137 109 124Q68 142 49 197Z')],
      [2, path('M62 409C127 235 310 117 450 140Q506 425 213 458Z')],
      [3, path('M103 392Q208 199 415 175Q438 365 218 422Z')],
      [4, path('M135 385Q237 240 384 211Q325 347 135 385Z')],
      [2, path('M61 446Q404 486 355 709Q200 833 57 567Z')],
      [5, path('M85 490Q341 532 319 684Q197 766 85 557Z')],
      [6, path('M111 538Q261 537 281 659Q196 682 111 538Z')],
    )
    for (const [x, y, r] of [
      [305, 280, 13],
      [260, 317, 20],
      [198, 351, 12],
      [232, 612, 28],
      [170, 579, 14],
    ])
      parts.push([1, ellipse(600 + x * sign, y, r)])
    for (const [x, y] of [
      [450, 525],
      [123, 730],
      [431, 700],
    ])
      parts.push([4, gleam(600 + x * sign, y, 46)])
  }
  return parts
}
const butterfly = sketch(
  'butterfly',
  '유리 날개 나비',
  '중급',
  'f9edcf 253555 238891 8adcc3 fe735d ffc459',
  wings(),
)

function mosaic() {
  const parts = [
    [1, ellipse(600, 450, 412)],
    [2, ellipse(600, 450, 390)],
    [3, ellipse(600, 450, 306)],
    [1, ellipse(600, 450, 278)],
    [2, ellipse(600, 450, 149)],
    [3, ellipse(600, 450, 131)],
    [1, ellipse(600, 450, 64)],
    [4, ellipse(600, 450, 46)],
  ]
  for (let i = 0; i < 16; i++) {
    const theta = (i * Math.PI) / 8
    const p = (r, a = 0) =>
      [600 + Math.cos(theta + a) * r, 450 + Math.sin(theta + a) * r].map(Math.round).join(' ')
    parts.push(
      [i % 2 ? 4 : 5, `M${p(375)}L${p(346, 0.157)}L${p(317)}L${p(346, -0.157)}Z`],
      [i % 2 ? 6 : 2, `M${p(267)}L${p(217, 0.168)}L${p(161)}L${p(217, -0.168)}Z`],
      [3, ellipse(600 + Math.cos(theta) * 218, 450 + Math.sin(theta) * 218, 14)],
      [i % 2 ? 1 : 5, ellipse(600 + Math.cos(theta) * 97, 450 + Math.sin(theta) * 97, 13)],
    )
  }
  return parts
}
const tile = sketch(
  'tile',
  '빛의 모자이크',
  '고급',
  '212859 437caa ffe8bd fd9659 ea5670 37af9b',
  mosaic(),
)

export const illustrations = [
  ['자연', tulip],
  ['풍경', sail],
  ['동물', fox],
  ['풍경', cottage],
  ['동물', whale],
  ['꽃무늬', blossom],
  ['자연', berry],
  ['풍경', peaks],
  ['동물', kitten],
  ['일상', cake],
  ['자연', butterfly],
  ['꽃무늬', tile],
].map(([category, t]) => ({ ...t, category }))

const patterns = [
  ['honey', '벌집', 'fff1d0 e99836 ffc443 f26c45 297e7c'],
  ['triangle', '삼각 격자', 'f8f4df 118b92 8bd5be ffc459 274c77'],
  ['diamond', '마름모', '2b345b 7fbad2 ffb595 d15978 ffdd9e'],
  ['check', '바둑판', 'f9efdb d96157 fffdf5 419e88 fcd58c'],
]

// Each tile is a separate closed contour. The narrow spaces form one
// connected background that can be painted independently of the tiles.
function pattern([kind, name, colors], cols) {
  const parts = [[1, frame]]
  const rows = Math.max(2, Math.round(cols * (kind === 'honey' ? 0.58 : 0.72)))
  const w = 952 / cols,
    h = 674 / rows
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = 600 + w * (col - (cols - 1) / 2),
        y = 450 + h * (row - (rows - 1) / 2)
      const color = 2 + ((col + row * 3) % 4)
      const polygon = (fill, coords) =>
        parts.push([
          fill,
          'M' +
            coords
              .map(([u, v]) => [x + u * w, y + v * h].map((n) => Math.round(n * 100) / 100).join(' '))
              .join('L') +
            'Z',
        ])
      if (kind === 'check') {
        polygon((row + col) % 2 ? 2 : 3, [
          [-0.47, -0.47],
          [0.47, -0.47],
          [0.47, 0.47],
          [-0.47, 0.47],
        ])
      } else if (kind === 'triangle') {
        polygon(color, [
          [-0.47, -0.47],
          [0.42, -0.47],
          [-0.47, 0.42],
        ])
        polygon(2 + (color % 4), [
          [0.47, 0.47],
          [-0.42, 0.47],
          [0.47, -0.42],
        ])
      } else if (kind === 'diamond') {
        polygon(color, [
          [0, -0.46],
          [0.46, 0],
          [0, 0.46],
          [-0.46, 0],
        ])
        if (row + 1 < rows && col + 1 < cols)
          polygon(2 + ((color + 1) % 4), [
            [0.5, 0.04],
            [0.96, 0.5],
            [0.5, 0.96],
            [0.04, 0.5],
          ])
      } else {
        if (col % 2 && row === rows - 1) continue
        const offset = col % 2 ? 0.5 : 0
        polygon(
          color,
          Array.from({ length: 6 }, (_, i) => [
            0.63 * Math.cos((i * Math.PI) / 3),
            offset + 0.54 * Math.sin((i * Math.PI) / 3),
          ]),
        )
      }
    }
  }
  const level =
    parts.length <= 15 ? '입문' : parts.length <= 30 ? '초급' : parts.length <= 50 ? '중급' : '고급'
  return { ...sketch(kind + '-' + cols, name, level, colors, parts), category: '도형 패턴' }
}

export const patternTemplates = (cols) => patterns.map((spec) => pattern(spec, cols))
export const sketches = [...illustrations, ...patternTemplates(6)]
export const motifs = parts.map(([category, id, name, colors, contours]) => ({
  ...sketch('part-' + id, name, '', colors, contours),
  category,
}))
export function findSketch(id) {
  if (id?.startsWith('part-')) return motifs.find((t) => t.id === id)
  const existing = sketches.find((t) => t.id === id)
  if (existing || !id) return existing
  const match = /^([a-z]+)-(10|[3-9])$/.exec(id)
  if (!match) return
  const spec = patterns.find(([kind]) => kind === match[1])
  if (spec) return pattern(spec, Number(match[2]))
}
