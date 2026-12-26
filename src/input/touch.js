import { length } from '../geometry/common.js'
import { matrix } from '../scene/model.js'
import { touchFace } from '../scene/regions.js'
import { hit } from '../scene/hit-test.js'

export function startTouch(s, p, notify) {
  const face = touchFace(s.doc, s.pin, p)
  if (
    s.editingSelection &&
    face &&
    !(s.faceSelection ? s.faceSelection.get(face.i.id)?.has(face.index ?? -1) : s.ids.has(face.i.id))
  ) {
    notify('선택한 면 안에서 붓결을 바꿔 주세요.')
    return
  }
  if (!face) {
    const paint = hit(s.doc, p, s.pin, false, 0)?.paint
    notify(
      paint?.medium && !paint.strength
        ? '재료 강도가 0%예요. 채우기에서 면을 편집해 재료 강도를 높이세요.'
        : '채색 재료를 적용한 면에서 드래그하세요. 기본 재료에는 바꿀 결이 없어요.',
    )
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
