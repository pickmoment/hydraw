const white = '#fffaf3'
const rose = '#ff8b8c'
const denim = '#596490'

export const seated = (pose) => ['앉기', '좌절', '컴퓨터'].includes(pose)
export const freeArms = (pose) => !['휴대폰', '커피', '먹기', '좌절', '컴퓨터'].includes(pose)
function pivot(ctx, x, y, angle) {
  ctx.translate(x, y)
  ctx.rotate((angle * Math.PI) / 180)
  ctx.translate(-x, -y)
}

// Limbs are layered around the torso so props and sleeves overlap correctly.
function legs(ctx, { path, oval, rect }, { pose, ink, legL, legR }, extra) {
  if (seated(pose)) return
  const leg = (d) => {
    path(d, null, ink, 30)
    path(d, null, denim, 22)
  }
  if (pose !== '달리기' && pose !== '걷기') rect(89, 205, 62, 29, 10, denim)
  for (const x of [102, 138]) {
    const left = x === 102
    ctx.save()
    pivot(ctx, x, 220, left ? legL : -legR)
    if (pose === '달리기') {
      if (left) {
        leg(`M102 220 L83 ${241 + extra * 0.57} L51 ${223 + extra * 0.38}`)
        oval(49, 222 + extra * 0.38, 13, 15, white)
      } else {
        leg(`M137 218 L159 ${207 + extra * 0.3} L186 ${233 + extra * 0.83}`)
        oval(185, 234 + extra * 0.83, 15, 11, white)
      }
    } else if (pose === '걷기') {
      if (left) {
        leg(`M105 218 L80 ${247 + extra}`)
        oval(79, 248 + extra, 15, 12, white)
      } else {
        leg(`M135 218 L159 ${248 + extra}`)
        oval(166, 249 + extra, 18, 10, white)
      }
    } else {
      rect(x - 11, 220, 22, 33 + extra, 10, denim)
      oval(x + (left ? -4 : 4), 251 + extra, 17, 10, white)
    }
    ctx.restore()
  }
}

function body(
  ctx,
  { path, oval, rect },
  { pose, fur, shirt, ink, outfit, accessory, view, armL, armR },
) {
  const back = view === '뒷모습'
  const sleeve = (d, x, y) => {
    ctx.save()
    if (freeArms(pose)) pivot(ctx, x < 120 ? 92 : 148, 168, x < 120 ? armL : -armR)
    path(d, null, ink, 29)
    path(d, null, shirt, 21)
    oval(x, y, 11, 12, fur)
    ctx.restore()
  }
  if (pose === '인사') sleeve('M153 176 Q191 203 205 137', 207, 128)
  else if (pose === '달리기') sleeve('M145 175 Q181 202 194 163', 197, 156)
  else if (pose === '걷기') sleeve('M146 167 Q173 184 187 190', 192, 192)
  else sleeve('M148 166 Q168 181 173 205', 175, 212)
  if (pose === '달리기') sleeve('M88 173 Q66 164 42 192', 37, 197)
  else if (pose === '걷기') sleeve('M92 170 Q76 187 54 202', 49, 205)
  else sleeve('M92 165 Q71 176 67 206', 65, 213)
  path('M80 218 Q80 166 101 144 L139 144 Q160 160 160 218 Q127 230 80 218Z', shirt)
  path('M87 212 Q120 221 153 212', null, ink, 2)
  if (!back) {
    if (outfit === '정장' || outfit === '교복') {
      path('M95 157 L120 205 L145 157Z', white)
      path('M120 157 L112 187 L120 200 L128 187Z', outfit === '정장' ? denim : rose)
      path('M119 205V219', null, ink, 2)
    } else if (outfit === '잠옷') {
      for (const y of [173, 189, 205]) oval(120, y, 3, 3, white, ink, 2)
      for (const x of [96, 143]) for (const y of [183, 204]) oval(x, y, 4, 4, white, null)
    } else if (outfit === '멜빵') {
      path('M90 163 H101 L104 184 H136 L138 163 H150 V221 Q120 229 90 221Z', denim)
      for (const x of [98, 142]) oval(x, 190, 4, 4, '#ffe397', ink, 2)
    } else {
      path('M120 198 C82 180 110 165 120 180 C134 164 156 182 120 198Z', white, null)
    }
  }
  if (accessory === '가방') {
    path('M92 158 L150 212', null, ink, 9)
    path('M92 158 L150 212', null, white, 4)
    rect(128, 195, 46, 34, 9, '#ed9760')
    path('M129 204 Q153 220 173 204', null, ink, 3)
  }
  if (seated(pose)) {
    for (const x of [90, 150]) {
      oval(x, 216, 21, 17, denim)
      oval(x, 222, 14, 17, white)
    }
  }
}

function prop({ path, rect, oval }, { pose, fur, shirt, ink, view }) {
  if (view === '뒷모습') return
  if (pose === '컴퓨터') {
    rect(23, 225, 194, 16, 6, '#dc9568')
    rect(81, 171, 116, 55, 8, '#a7b9de')
    oval(139, 198, 9, 9, white, null)
    return
  }
  if (!['휴대폰', '커피', '먹기', '좌절'].includes(pose)) return
  for (const side of [-1, 1]) {
    const d = `M${120 + side * 52} 206 l${-side * 27} -12`
    path(d, null, ink, 29)
    path(d, null, shirt, 21)
  }
  if (pose === '휴대폰') {
    rect(100, 150, 40, 60, 8, '#8aa1d3')
    oval(110, 161, 4, 4, ink, null)
  } else if (pose === '커피') {
    oval(145, 188, 14, 12, white)
    rect(99, 164, 44, 44, 10, white)
    oval(121, 168, 22, 5, '#8a5640')
    path('M113 154 q-6 -6 0 -13 M125 154 q-6 -6 0 -13', null, white, 3)
  } else if (pose === '먹기') {
    oval(120, 173, 27, 12, white)
    path('M89 174 H151 Q143 209 120 207 Q96 209 89 174Z', '#f0ac72')
    path('M131 173 l20 -29 M139 174 l20 -24')
  }
  for (const x of [94, 146]) oval(x, 192, 12, 11, fur)
}

function expression({ path, oval, rect }, { ink, expression: face, eyes, species, accessory, mouth }) {
  for (const side of [-1, 1]) {
    const x = 120 + side * 33
    oval(x + side * 12, 121, face === '홍조' ? 20 : 12, face === '홍조' ? 11 : 6, rose, null)
    if (['행복', '감동'].includes(face) || (face === '기본' && eyes === '반달눈')) {
      path(`M${x - 10} 107 q10 -18 20 0`, null, ink, 5)
    } else if (['졸림', '황당', '절망'].includes(face)) {
      path(`M${x - 11} 104 q11 ${face === '졸림' ? 8 : 0} 22 0`, null, ink, 4)
      if (face === '황당') oval(x, 109, 4, 5, ink, null)
      if (face === '절망') path(`M${x - 8} 82v10 M${x} 80v12 M${x + 8} 83v9`, null, ink, 2)
    } else if (face === '당황' || face === '충격') {
      oval(x, 104, 14, 16, white, ink, 3)
      oval(x, 104, 4, 5, ink, null)
    } else {
      const big = eyes === '동그란 눈'
      oval(x, 105, big ? 11 : 6, big ? 13 : 9, ink, null)
      oval(x - 1, 102, big ? 4 : 2, big ? 4 : 2, white, null)
    }
    if (['분노', '슬픔', '의심'].includes(face) || eyes === '처진 눈') {
      const dy = face === '분노' ? -10 : face === '의심' ? 9 * side : 10
      path(`M${x - side * 11} ${88 - dy / 2} l${side * 22} ${dy}`, null, ink, 4)
    }
    if (face === '슬픔' || face === '감동') {
      path(`M${x} 116 q-13 19 0 20 q12 0 0 -20Z`, '#8bd8f5', ink, 2)
    }
    if (accessory === '안경') rect(x - 22, 86, 44, 34, 14, '#ffffff20')
  }
  if (accessory === '안경') path('M109 99 Q120 94 131 99')
  if (face === '당황') path('M169 64 C141 97 196 98 169 64Z', '#79ccf3', ink, 2)
  if (face === '기본' && mouth === '무표정') path('M109 130h22')
  else if (face === '기본' && mouth === '벌린 입') oval(120, 131, 8, 10, rose)
  else if (face === '충격') oval(120, 131, 12, 15, ink, null)
  else if (face === '졸림') oval(120, 131, 8, 6, ink, null)
  else if (face === '행복' || face === '감동') {
    path('M103 120 Q120 125 137 120 Q133 144 120 144 Q107 144 103 120Z', rose, ink, 3)
  } else if (face === '분노' || face === '슬픔' || face === '절망') {
    path('M108 135 Q120 122 132 135')
  } else if (face === '당황') path('M104 132l6 -5 6 5 6 -5 6 5 6 -5', null, ink, 3)
  else if (face === '황당' || face === '의심') path('M109 130h22')
  else if (species === '사람') path('M109 126 Q120 138 131 126')
  else {
    oval(120, 116, 6, 4, ink, null)
    path('M107 124 Q111 135 120 124 Q129 135 133 124', null, ink, 3)
  }
}

function head(ctx, b, item) {
  const { path, oval, rect } = b
  const { fur, ink, species, view, hair, hairColor, accessory, shirt, face } = item
  const back = view === '뒷모습'
  const square = face === '각진 얼굴'
  if (face === '계란형') {
    ctx.translate(120, 0)
    ctx.scale(0.86, 1)
    ctx.translate(-120, 0)
  }
  if (species === '고양이') {
    const chin = square
      ? 'L191 140 L170 162 H70 L49 140 Z'
      : 'C209 132 177 162 120 162 C63 162 31 132 49 91Z'
    path('M49 91 Q47 54 55 29 Q61 13 91 48 Q120 41 149 48 Q180 13 185 29 Q193 54 191 91 ' + chin, fur)
    if (!back) {
      path('M60 61 L62 36 L80 53Z M180 61 L178 36 L160 53Z', rose, null)
      path('M37 108l20 4 M38 128l19 -5 M203 108l-20 4 M202 128l-19 -5', null, ink, 3)
    }
    path('M109 55l3 10 M121 53v12 M133 55l-3 10', null, ink, 4)
  } else if (species === '사람') {
    if (hair === '묶은 머리') oval(163, 41, 31, 30, hairColor)
    if (hair === '장발') rect(43, 42, 154, 147, 38, hairColor)
    else if (hair === '단발') rect(43, 47, 154, 103, 36, hairColor)
    for (const x of [51, 189]) oval(x, 111, 13, 15, fur)
    if (square) rect(50, 44, 140, 118, 26, back ? hairColor : fur)
    else oval(120, 101, 70, 61, back ? hairColor : fur)
    path(
      'M49 107 C21 7 211 2 191 107 Q165 94 157 65 Q144 85 104 84 L116 68 Q76 90 63 81Z',
      hairColor,
      back ? null : ink,
    )
    if (hair === '곱슬머리')
      for (let i = 0; i < 7; i++) {
        const t = (Math.PI * i) / 6
        oval(120 + 64 * Math.cos(t), 75 - 31 * Math.sin(t), 20, 19, hairColor)
      }
  } else {
    const rabbit = species === '토끼'
    for (const x of [rabbit ? 88 : 66, rabbit ? 152 : 174]) {
      oval(x, 51, rabbit ? 18 : 26, rabbit ? 44 : 26, fur)
      if (!back) oval(x, 51, rabbit ? 9 : 14, rabbit ? 32 : 14, rose, null)
    }
    if (square) rect(46, 46, 148, 116, 25, fur)
    else oval(120, 104, 74, 58, fur)
    if (!rabbit && !back) oval(120, 124, 24, 18, white, null)
  }
  if (!back) {
    ctx.save()
    if (view !== '정면') ctx.translate(view === '왼쪽' ? -14 : 14, 0)
    expression(b, item)
    ctx.restore()
  }
  if (accessory === '모자') {
    path('M68 68 C65 5 175 5 172 68Z', shirt)
    rect(58, 58, 124, 18, 9, white)
    oval(120, 21, 9, 7, shirt)
  } else if (accessory === '리본') {
    path('M154 53 Q187 13 187 51 Q187 84 154 53 Q120 86 120 52 Q120 16 154 53Z', rose)
    oval(154, 52, 10, 10, rose)
  }
}

export function drawActor(ctx, item, b) {
  const { pose, view, trail, build } = item
  const style = { ...item }
  const { oval } = b
  const low = seated(pose)
  if (!item.silhouette) oval(120, 255, 78, 10, '#39284922', null)
  for (let i = trail ? 2 : 0; i >= 0; i--) {
    ctx.save()
    if (i) ctx.globalAlpha *= i === 2 ? 0.13 : 0.27
    if (view === '왼쪽' || view === '오른쪽') {
      ctx.translate(120, 0)
      ctx.scale(view === '왼쪽' ? -0.92 : 0.92, 1)
      ctx.translate(-120, 0)
      style.view = '오른쪽'
    }
    ctx.translate(-i * 14, low ? 20 : 0)
    if (pose === '엎드리기') {
      ctx.translate(128, 182)
      ctx.rotate(-Math.PI / 2)
      ctx.scale(0.85, 0.85)
      ctx.translate(-120, -146)
    }
    // Anchor the torso and limbs at ground level and pivot the head at the neck.
    const tall = build === '5등신' ? 1.28 : build === '3등신' ? 1.19 : 1
    const headScale = build === '5등신' ? 0.39 : build === '3등신' ? 0.64 : 1
    const bodyScale = build === '5등신' ? 0.81 : build === '3등신' ? 0.91 : 1
    const extra = low ? 0 : build === '5등신' ? 68 : build === '3등신' ? 37 : 0
    ctx.translate(120, 220 - extra)
    ctx.scale(bodyScale, 1)
    ctx.translate(-120, -220)
    legs(ctx, b, item, extra)
    ctx.translate(0, 220)
    ctx.scale(1, tall)
    ctx.translate(0, -220)
    body(ctx, b, style)
    ctx.save()
    ctx.translate(120, 160)
    ctx.scale(headScale / bodyScale, headScale / tall)
    ctx.translate(-120, -160)
    pivot(ctx, 120, 117, item.tilt)
    if (pose === '좌절' || pose === '달리기') {
      ctx.translate(120, 153)
      ctx.rotate(pose === '좌절' ? -0.17 : 0.14)
      ctx.translate(-120, pose === '좌절' ? -125 : -153)
    }
    head(ctx, b, style)
    ctx.restore()
    prop(b, style)
    ctx.restore()
  }
}
