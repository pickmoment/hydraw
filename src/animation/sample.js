import { project } from '../scene/model.js'
import { dot, layer, line, oval, paint, path, white } from '../artwork/shapes.js'
import { createAnimation } from './model.js'

export function smile() {
  const ink = '#30304b'
  const ball = layer(
    '얼굴',
    oval(600, 788, 204, 24, '#d6d3ed'),
    oval(600, 428, 304, 304, '#ff8059', ink, 20),
    oval(495, 234, 78, 30, '#ffb090'),
    oval(414, 486, 38, 22, '#ed584c'),
    oval(786, 486, 38, 22, '#ed584c'),
  )
  const face = layer(
    '눈과 입',
    line('M440 418C445 418 478 418 483 418', 26, ink),
    line('M717 418C722 418 755 418 760 418', 26, ink),
    path('M500 488C562 486 638 486 700 488C638 496 562 496 500 488Z', ink, ink, 14),
  )
  const movie = createAnimation(project({ layers: [ball, face] }))
  movie.base.name = '활짝 웃는 공'
  movie.base.bg = '#f7f6fc'
  movie.base.layers[0].locked = true
  const [rest] = movie.tracks[1]
  const smiling = [
    'M438 423C450 373 501 373 516 423',
    'M684 423C699 373 750 373 762 423',
    'M500 452C562 476 638 476 700 452C688 612 512 612 500 452Z',
  ]
  const items = rest.items.map((item, i) => ({ ...item, d: smiling[i] }))
  movie.tracks[1] = [
    rest,
    { index: 6, items, nodeEase: 'smooth' },
    { index: 12, items },
    { ...rest, index: 18, nodeEase: 'smooth' },
  ]
  return movie
}

export function bounce() {
  const ink = '#30304b'
  const sky = layer(
    '하늘과 언덕',
    dot(932, 195, 97, '#ffdc84'),
    paint('M0 532 Q290 336 676 553 T1200 429 V900 H0Z', '#b5e3dc'),
    paint('M0 525 Q350 670 842 507 Q1100 413 1200 515 V900 H0Z', '#81cec1'),
    paint('M0 675 Q600 569 1200 675 V900 H0Z', '#fdf2d5'),
    line('M136 274 h200 M806 359 h264 M322 154 h72', 18, white),
    line('M198 733 l-14 -24 M220 731 l14 -29 M1000 800 l19 -17 M971 803 l-9 -22', 10, '#eab77c'),
  )
  const shadow = layer('그림자', oval(600, 741, 158, 23, '#d7b698'))
  const ball = layer(
    '통통이',
    oval(0, 0, 125, 125, '#ff8059', ink, 9),
    oval(-45, -80, 33, 13, '#ffb090'),
    dot(-39, -3, 11, ink),
    dot(39, -3, 11, ink),
    oval(-67, 22, 16, 9, '#fb5e51'),
    oval(67, 22, 16, 9, '#fb5e51'),
    line('M-18 24 Q0 49 18 24', 8, ink),
  )
  const movie = createAnimation(project({ layers: [sky, shadow, ball] }))
  movie.base.name = '통통 튀는 공'
  movie.base.bg = '#e3f5fc'
  movie.base.layers[0].locked = true
  movie.count = 16
  const poses = Array.from({ length: 16 }, (_, i) => {
    const t = 1 - Math.abs(i - 8) / 8
    const sy = i === 8 ? 0.68 : i === 7 || i === 9 ? 1.16 : i === 6 || i === 10 ? 1.09 : 1
    const sx = 1 / Math.sqrt(sy)
    return { sx, sy, y: 740 - 125 * sy - 435 * (1 - t * t) }
  })
  const items = movie.tracks[2][0].items
  movie.tracks[2] = poses.map(({ sx, sy, y }, index) => ({
    index,
    items: items.map((item) => ({ ...item, m: [sx, 0, 0, sy, 600, y] })),
  }))
  const shade = movie.tracks[1][0].items[0]
  movie.tracks[1] = poses.map(({ y }, index) => {
    const s = 0.36 + y / 1000
    return { index, items: [{ ...shade, m: [s, 0, 0, 1, 600 * (1 - s), 0], opacity: s * 0.8 }] }
  })
  return movie
}
