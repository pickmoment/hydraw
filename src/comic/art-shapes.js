// The same local coordinates are used by the editor, thumbnails and exported pages.
export function brushes(ctx, ink, weight, outline = false, silhouette = false) {
  function paint(path, fill, stroke = ink, width = weight) {
    if (fill && !outline) {
      ctx.fillStyle = silhouette ? ink : fill
      ctx.fill(path)
    }
    if (stroke && width > 0) {
      ctx.strokeStyle = silhouette ? ink : stroke
      ctx.lineWidth = width
      ctx.stroke(path)
    }
  }
  function path(d, ...style) {
    paint(new Path2D(d), ...style)
  }
  function oval(x, y, w, h, ...style) {
    const p = new Path2D()
    p.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
    paint(p, ...style)
  }
  function rect(x, y, w, h, r, ...style) {
    const p = new Path2D()
    p.roundRect(x, y, w, h, r)
    paint(p, ...style)
  }
  return { path, oval, rect }
}

// Keep bursts and hatching identical across paints, without storing generated coordinates.
const noise = (i) => Math.abs(Math.sin(i * 31.73 + 4.9) * 397.2) % 1

export function drawEffect(ctx, { effect, w, h, color, angle, weight, density, length, strength }) {
  ctx.globalAlpha *= Math.min(100, Math.max(0, strength)) / 100
  ctx.translate(w / 2, h / 2)
  const n = Math.max(1, Math.min(100, density))
  const reach = Math.max(1, Math.min(100, length)) / 100
  const { path, oval, rect } = brushes(ctx, color, weight)
  const turn = (angle * Math.PI) / 180
  const scale = Math.min(w, h) / 240
  if (['집중선', '속도선', '망점', '사선', '그물무늬', '먹구름선'].includes(effect)) {
    ctx.scale(w / 240, h / 240)
    ctx.rotate(turn)
    if (effect === '집중선') {
      for (let i = 0; i < n * 2; i++) {
        ctx.rotate(Math.PI / n)
        const tip = -120 + (35 + 65 * noise(i)) * reach
        path(`M-180 -${weight * noise(i + 2)} L${tip} 0 L-180 ${weight * noise(i + 1)}Z`, color, null)
      }
    } else if (effect === '속도선' || effect === '먹구름선') {
      if (effect === '먹구름선') ctx.rotate(Math.PI / 2)
      for (let i = 0; i < n * 2; i++) {
        const y = noise(i) * 340 - 170
        const x = effect === '먹구름선' ? -185 : noise(i + 1) * 280 - 200
        const end = x + reach * (110 + 230 * noise(i + 2))
        const d = weight * (0.1 + noise(i + 3)) * 0.45
        path(`M${x} ${y - d} L${end} ${y} L${x} ${y + d}Z`, color, null)
      }
    } else {
      const step = 4 + (100 - n) * 0.27
      ctx.rotate(Math.PI / 4)
      const radius = Math.min(step / 2, weight * (0.1 + reach * 0.7))
      for (let x = -170; x <= 170; x += step) {
        if (effect === '망점') {
          for (let y = -170; y <= 170; y += step) oval(x, y, radius, radius, color, null)
        } else {
          path(`M${x} -170v340`, null, color, radius)
          if (effect === '그물무늬') path(`M-170 ${x}h340`, null, color, radius)
        }
      }
    }
    return
  }

  ctx.scale(scale, scale)
  ctx.rotate(turn)
  switch (effect) {
    case '충격파':
      for (let i = 0; i < 4 + Math.floor(n / 5); i++) {
        ctx.rotate((2 * Math.PI) / (4 + Math.floor(n / 5)))
        path(`M-8 -64 L0 -${64 + reach * (25 + 28 * noise(i))} L9 -64`, null, color, weight)
      }
      break
    case '떨림선':
      for (let i = 0; i < 2; i++) {
        path('M-70 -70 Q-103 -20 -78 45 M-94 -51 Q-117 -18 -97 23')
        ctx.rotate(Math.PI)
      }
      break
    case '핏줄':
      for (let i = 0; i < 4; i++) {
        path('M-9 -98 Q-3 -4 -98 -9 Q-30 -28 -9 -98Z', '#ff624e')
        ctx.rotate(Math.PI / 2)
      }
      break
    case '땀방울':
      path('M-21 -98 C-26 -55 -101 0 -73 51 C-50 96 17 70 14 27 C12 -18 -26 -63 -21 -98Z', '#76d7ff')
      path('M-58 14 Q-69 47 -42 52', null, '#fff', 9)
      path('M62 -79 Q17 -8 63 -8 Q111 -10 62 -79Z', '#76d7ff')
      break
    case '반짝임':
      for (const [x, y, s] of [
        [-27, -20, 71],
        [63, 45, 37],
        [59, -65, 21],
        [-61, 74, 18],
      ]) {
        ctx.save()
        ctx.translate(x, y)
        ctx.scale(s / 70, s / 70)
        path('M0 -70 Q9 -9 54 0 Q9 9 0 70 Q-9 9 -54 0 Q-9 -9 0 -70Z', '#ffda61')
        ctx.restore()
      }
      break
    case '수면':
      for (let i = 0; i < 3; i++) {
        const x = i * 54 - 89,
          y = 48 - i * 72,
          size = 27 + i * 17
        path(`M${x} ${y}h${size} l-${size} ${size} h${size}`, null, color, weight + 4)
      }
      break
    case '홍조':
      for (const x of [-64, 64]) {
        oval(x, 0, 46, 22, '#ff829197', null)
        for (let j = -1; j <= 1; j++) path(`M${x + 15 * j + 5} -12l-10 24`, null, '#eb546b', weight)
      }
      break
    case '눈물':
      for (const x of [-57, 57]) {
        rect(x - 19, -88, 38, 174, 18, '#88ddff')
        path(`M${x - 6} -62v91`, null, 'white', 8)
        oval(x + 25, 86, 12, 9, '#88ddff')
      }
      break
    case '영혼 이탈':
      path('M-68 100 C64 3 -114 -16 -63 -78 C-27 -123 75 -94 63 -35 C52 25 77 70 -68 100Z', '#ffffffdc')
      for (const x of [-28, 22]) oval(x, -49, 7, 15, color, null)
      oval(0, -12, 12, 15, color, null)
      break
    case '하트':
      path(
        'M0 91 C-34 57 -119 8 -92 -53 C-75 -96 -23 -85 0 -44 C30 -89 76 -96 94 -52 C118 13 31 59 0 91Z',
        '#ff7587',
      )
      path('M-70 -35 Q-66 -52 -49 -54', null, '#fff', 10)
      break
  }
}
