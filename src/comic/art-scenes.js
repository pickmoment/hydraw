import { brushes } from './art-shapes.js'

const times = {
  아침: ['#fff2db', '#eebc94', '#ffe49c', '#9fd8e8', '#fffae6'],
  낮: ['#f5f5e8', '#e8c0a0', '#fff399', '#86c6f6', '#e9f8ff'],
  저녁: ['#f9d4c0', '#c58682', '#fff092', '#9a88c3', '#ffac7b'],
  밤: ['#7c819e', '#606077', '#fffada', '#343761', '#737bc2'],
}

const wood = '#da9667',
  pale = '#fff7e8',
  leaf = '#68b69a',
  dark = '#527b79',
  blue = '#82a7c7',
  gold = '#ffc76d'

function skyline({ oval, rect, path }, night, sun, simple) {
  oval(303, 55, 23, 23, sun, null)
  if (simple) return
  if (night) {
    for (let i = 0; i < 35; i++) oval((i * 73) % 397, (i * 47) % 143, 1.5, 1.5, pale, null)
  } else {
    for (const [x, y] of [
      [13, 64],
      [166, 30],
      [311, 93],
    ]) {
      path(`M${x} ${y} q-4 -14 17 -16 q19 -31 38 0 q25 -3 27 16Z`, '#ffffffb0', null)
    }
  }
  for (let i = 0; i < 12; i++) {
    const x = i * 36 - 7,
      y = 95 + ((i * 61) % 56)
    rect(x, y, 33, 90, 2, night ? '#464b74' : '#b2cbd5', null)
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++)
        rect(x + 5 + j * 9, y + 7 + k * 14, 5, 8, 1, night ? gold : '#dbe6e8', null)
  }
}

function outside(b, style, sun, lower) {
  const { rect, path, oval } = b
  const { scene, simple, time } = style
  const night = time === '밤'
  if (scene === '우주') {
    for (let i = 0; i < (simple ? 12 : 100); i++) {
      const d = i % 5 ? 0.8 : 2
      oval((i * 179) % 400, (i * 43) % 300, d, d, pale, null)
    }
    oval(85, 88, 43, 43, '#cd91cf')
    path('M42 85 Q-10 123 90 98 Q171 72 128 71', null, gold, 7)
    oval(321, 197, 20, 20, blue)
    return
  }
  skyline(b, night, sun, simple || scene !== '거리')
  if (scene === '바닷가') {
    rect(0, 123, 400, 147, 0, night ? '#5873a9' : '#5dbbce')
    path('M0 217 Q106 185 191 219 T400 205 V300 H0Z', '#ffe4b3', null)
    path('M0 217 Q106 185 191 219 T400 205', null, pale, 6)
    if (simple) return
    for (let i = 0; i < 15; i++)
      path(`M${(i * 47) % 380} ${135 + i * 4}q12 4 24 0`, null, '#ffffffaa', 2)
    path('M303 128l-5 -55 -36 54Z M306 88l22 35h-21Z', pale)
    path('M258 131h76l-12 11h-51Z', wood)
    path('M59 154L83 246', null, wood, 5)
    path('M8 182Q28 108 125 150Z', '#ff8e77')
    path('M46 172 Q50 145 59 141 Q78 145 89 160Z', pale)
  } else if (scene === '거리') {
    rect(0, 177, 400, 123 + lower, 0, '#d8d4d2')
    rect(0, 188, 400, 43, 0, '#8f95a1')
    for (let x = 0; x < 400; x += 46) rect(x, 208, 27, 3, 0, pale, null)
    if (simple) return
    for (const x of [-20, 302]) {
      rect(x, 67, 120, 115, 0, pale)
      rect(x + 16, 121, 55, 44, 2, blue)
      rect(x + 78, 118, 34, 64, 3, dark)
      rect(x + 15, 76, 85, 15, 6, gold)
      for (let i = 0; i < 8; i++) rect(x + i * 15, 99, 15, 20, 5, i % 2 ? pale : '#ec8469')
    }
  } else {
    path('M0 135 Q93 80 218 145 Q307 109 400 134 V300 H0Z', night ? dark : leaf, null)
    path('M0 184 Q200 135 400 187 V300 H0Z', night ? '#527f80' : '#acda98', null)
    if (simple) return
    if (scene === '공원') {
      path(
        `M188 163 L225 163 L${332 + lower * 0.78} ${300 + lower} H${33 - lower * 1.13}Z`,
        '#ffe0b2',
        null,
      )
      for (const x of [53, 337]) {
        rect(x - 7, 93, 14, 100, 4, wood)
        oval(x, 91, 48, 65, night ? dark : leaf)
        path(`M${x} 157v-58m-19 15l19 17 17 -19`)
      }
      rect(49, 182, 89, 24, 4, wood)
      rect(46, 210, 95, 8, 3, wood)
      path('M57 219v16 M130 219v16', null, dark, 5)
    }
    for (let i = 0; i < (scene === '공원' ? 17 : 65); i++) {
      const x = (i * 79) % 400,
        y = 188 + ((i * 59) % 108)
      if (scene === '공원' && x > 100 && x < 310) continue
      path(`M${x} ${y}v10`, null, dark, 2)
      oval(x, y, 6, 6, i % 3 === 0 ? '#ff8b95' : pale, null)
      oval(x, y, 2, 2, gold, null)
    }
  }
}

function interior(b, style, sky, wall, floor, sun, lower) {
  const { rect, oval, path } = b
  const { scene, simple, time } = style
  const night = time === '밤'
  const windowView = (x, y, w, h) => {
    rect(x - 4, y - 4, w + 8, h + 8, 4, pale)
    rect(x, y, w, h, 1, sky)
    if (scene === '카페' || x > 190) oval(x + w * 0.74, y + h * 0.26, h * 0.14, h * 0.14, sun, null)
    if (!simple) {
      for (let i = 0; i < 4; i++) {
        const height = h * (0.2 + ((3 * i) % 4) * 0.09)
        rect(x + (i * w) / 4, y + h - height, w / 4, height, 0, night ? '#47486e' : '#bed3db', null)
      }
      rect(x + w / 2 - 2, y, 4, h, 0, pale)
    }
  }
  const plant = (x) => {
    for (const side of [-1, 1]) {
      path(
        `M${x} 194 q${-side * 14} -23 ${side * 26} -41 q${side * 5} 34 ${-side * 26} 41Z`,
        side === 1 ? leaf : dark,
      )
    }
    oval(x, 159, 10, 27, leaf)
    path(`M${x - 19} 188 h38 l-5 35 h-28Z`, pale)
    rect(x - 21, 186, 42, 8, 3, wood)
  }
  const laptop = (x, y) => {
    rect(x, y, 75, 43, 3, '#60647c')
    rect(x + 4, y + 4, 67, 35, 1, '#acdbed', null)
    rect(x + 26, y + 43, 22, 10, 0, '#60647c')
    rect(x + 17, y + 50, 40, 4, 2, '#60647c')
  }
  const desk = (x, y, w) => {
    for (const left of [x + 5, x + w - 15]) rect(left, y, 10, 61, 2, wood)
    rect(x, y, w, 12, 3, '#f4bd86')
  }
  rect(0, 0, 400, 300, 0, wall, null)
  rect(0, 206, 400, 94 + lower, 0, floor, null)
  rect(0, 197, 400, 10, 0, pale)
  if (!simple)
    for (let x = -20; x <= 420; x += 47)
      path(`M${x} 208 l${(x - 200) * 0.37} 92`, null, '#5539492a', 1.7)
  if (scene === '지하철') {
    for (const x of [15, 272]) {
      windowView(x, 55, 112, 74)
      rect(x - 7, 146, 126, 62, 8, blue)
      rect(x - 8, 194, 128, 28, 8, '#7496bc')
    }
    for (const x of [143, 200]) {
      rect(x, 31, 57, 185, 3, '#d0d8df')
      rect(x + 9, 55, 39, 73, 8, sky)
    }
    path('M0 21H400', null, dark, 6)
    if (!simple)
      for (let x = 25; x < 400; x += 50) {
        path(`M${x} 20v13`)
        oval(x, 42, 9, 9, null, wood, 5)
      }
    return
  }
  if (scene === '교실') {
    rect(37, 31, 250, 105, 3, wood)
    rect(44, 38, 236, 91, 0, dark)
    rect(270, 149, 89, 70, 2, wood)
    if (!simple) {
      oval(336, 53, 20, 20, pale)
      path('M335 40v13l10 6')
      path('M60 62h80 M60 77h146 M60 92h95 M219 105l20 -41 20 41Z', null, pale, 3)
    }
    for (const x of [19, 153, 287]) desk(x, 187, 95)
    return
  }
  if (scene === '주방') {
    for (let x = 0; x < 300; x += 60) {
      rect(x, 30, 60, 58, 2, leaf)
      rect(x, 147, 60, 68, 2, pale)
      path(`M${x + 23} 77h14 M${x + 23} 157h14`)
    }
    rect(0, 136, 307, 11, 1, wood)
    rect(300, 42, 87, 178, 9, '#e0e9e7')
    path('M300 102h87 M312 72v20 M312 116v28', null, dark, 4)
    if (!simple) {
      rect(24, 112, 64, 24, 7, '#fb917e')
      rect(19, 107, 74, 5, 2, pale)
      rect(46, 101, 17, 6, 3, dark)
      path('M213 134v-27q0 -17 19 -12v12', null, dark, 5)
    }
    return
  }
  if (scene === '카페') {
    windowView(23, 33, 172, 140)
    rect(238, 45, 140, 88, 3, wood)
    rect(243, 50, 130, 78, 2, dark)
    if (!simple) {
      path('M260 66h55 M260 80h74 M260 94h61 M260 108h72', null, pale, 3)
      for (const x of [60, 159]) {
        path(`M${x} 0v41`)
        path(`M${x - 24} 64q24 -51 48 0Z`, gold)
      }
    }
    rect(231, 149, 169, 73, 2, wood)
    rect(226, 145, 174, 12, 4, pale)
    desk(30, 177, 117)
    oval(89, 166, 13, 7, pale)
    rect(61, 156, 24, 21, 6, pale)
    return
  }
  if (scene === '회사') {
    for (let i = 0; i < 3; i++) windowView(35 + i * 109, 33, 102, 89)
    for (const x of [11, 151, 291]) {
      desk(x, 168, 112)
      laptop(x + 14, 114)
      if (!simple) rect(x + 43, 177, 61, 55, 11, '#8785a7')
    }
    return
  }
  windowView(218, 28, 145, 100)
  if (!simple) {
    for (const x of [202, 351]) path(`M${x} 17 h25 l-7 71 10 58 h-34 l11 -58Z`, '#9bcac1')
    path('M189 16h202', null, wood, 6)
    rect(64, 34, 68, 59, 2, pale)
    path('M72 84l20 -25 11 13 9 -8 13 20Z', leaf, null)
    oval(112, 50, 7, 7, gold, null)
    oval(204, 252, 121, 29, '#fff1c5')
  }
  plant(355)
  if (scene === '침실') {
    rect(14, 105, 25, 128, 7, wood)
    rect(22, 183, 246, 47, 7, wood)
    rect(27, 159, 239, 47, 12, pale)
    rect(34, 133, 83, 29, 13, pale)
    rect(106, 153, 165, 58, 10, blue)
    if (!simple) for (let x = 121; x < 260; x += 29) path(`M${x} 156v51`, null, '#ccddee', 6)
  } else {
    rect(38, 123, 239, 94, 17, leaf)
    rect(35, 173, 248, 51, 16, '#73a993')
    for (const x of [28, 263]) rect(x, 151, 32, 77, 11, leaf)
    rect(71, 139, 47, 39, 10, gold)
    desk(142, 200, 113)
  }
}

export function drawScene(ctx, style) {
  const { w, h, scene, time, flip, outline, tint } = style
  if (scene === '단색') {
    ctx.fillStyle = tint
    ctx.fillRect(0, 0, w, h)
    return
  }
  if (flip) {
    ctx.translate(w, 0)
    ctx.scale(-1, 1)
  }
  const [wall, floor, sun, top, base] = times[time] || times.아침
  const outdoor = ['공원', '바닷가', '거리', '꽃밭', '우주'].includes(scene)
  const sky = ctx.createLinearGradient(0, 0, 0, 220)
  sky.addColorStop(0, scene === '우주' ? '#363465' : top)
  sky.addColorStop(1, scene === '우주' ? '#9667af' : base)
  // Preserve the proportions of clocks, furniture and trees in portrait frames.
  // Extend the sky and ground rather than stretching a room to the entire strip.
  const sx = w / 400,
    sy = Math.min(h / 300, sx * 1.13)
  const extra = h / sy - 300
  const upper = extra * 0.7,
    lower = extra - upper
  ctx.scale(sx, sy)
  ctx.translate(0, upper)
  ctx.fillStyle = outline ? pale : outdoor ? sky : wall
  ctx.fillRect(0, -upper, 400, 300 + extra)
  if (!outline && lower > 0 && scene !== '우주') {
    const ground = {
      공원: time === '밤' ? dark : '#acda98',
      꽃밭: time === '밤' ? dark : '#acda98',
      바닷가: '#ffe4b3',
      거리: '#d8d4d2',
    }
    ctx.fillStyle = ground[scene] || floor
    ctx.fillRect(0, 299, 400, lower + 1)
  }
  const b = brushes(ctx, outline ? '#565166' : '#584659', 1.9, outline)
  if (outdoor) outside(b, style, sun, lower)
  else interior(b, style, sky, wall, floor, sun, lower)
  if (!outline && time === '밤' && scene !== '우주') {
    ctx.fillStyle = '#29185433'
    ctx.fillRect(0, -upper, 400, 300 + extra)
  }
}
