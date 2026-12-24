import { length } from '../geometry/common.js'
import { matrix } from '../scene/model.js'
import { touchFace } from '../scene/regions.js'

export function startTouch(s, p, notify) {
  const face = touchFace(s.doc, s.pin, p)
  if (!face) {
    notify('화풍을 적용한 면에서 드래그하세요. 기본 단색에는 바꿀 결이 없어요.')
    return
  }
  notify('')
  const inverse = matrix(face.i).inverse()
  const width = s.touchSize * Math.sqrt(Math.abs(inverse.a * inverse.d - inverse.b * inverse.c))
  const { x, y } = inverse.transformPoint(p)
  return {
    t: 'touch',
    before: s.doc,
    face,
    inverse,
    points: [{ x, y }],
    width,
    strength: s.touchStrength,
  }
}

export function moveTouch(drag, p) {
  const {
    face: { i, index, previous, clip },
    points,
    inverse,
    width,
    strength,
  } = drag
  const { x, y } = inverse.transformPoint(p)
  if (length(points.at(-1), { x, y }) < width / 20) return
  points.push({ x, y })
  const touches = [...previous, { points: points.slice(), width, strength, clip }]
  if (index == null) i.touches = touches
  else i.patches = i.patches.with(index, { ...i.patches[index], touches })
}
