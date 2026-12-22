import { History } from './history.js'
import { defaultSize, validSize } from '../shared/dimensions.js'
export function openProject(data) {
  if (data?.version !== 1 || !Number.isInteger(data.index) || !data.frames?.[data.index])
    throw Error('지원하지 않는 프로젝트예요.')
  const paints = (v) => v === 'none' || CSS.supports('color', String(v))
  const history = new History(null, data)
  for (const f of history.frames) {
    // Early v1 projects used the same fixed canvas for every frame.
    if (f.width === undefined && f.height === undefined) Object.assign(f, defaultSize)
    if (
      !validSize(f) ||
      !f.layers?.length ||
      typeof f.name !== 'string' ||
      !f.style ||
      !paints(f.bg) ||
      !f.palette?.every(paints)
    )
      throw Error('프로젝트 정보를 확인해 주세요.')
    for (const l of f.layers) {
      if (
        !Array.isArray(l.items) ||
        !l.items.every((r) => history.items.has(r)) ||
        typeof l.name !== 'string' ||
        !/^[\w-]+$/.test(l.id)
      )
        throw Error('레이어 정보를 확인해 주세요.')
    }
  }
  for (const i of history.items.values()) {
    if (
      typeof i.d !== 'string' ||
      (i.fill && !paints(i.fill)) ||
      (i.stroke && !paints(i.stroke)) ||
      (i.m && !(i.m.length === 6 && i.m.every(Number.isFinite)))
    )
      throw Error('도형 정보를 확인해 주세요.')
  }
  return history
}
