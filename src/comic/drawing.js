import { History } from '../storage/history.js'
import { openProject } from '../storage/project.js'
import { project, layer } from '../scene/model.js'
import { render } from '../scene/render.js'
import { withoutWorkOnlyPhotos } from '../scene/photo-mode.js'
import { pendingImages, rasterImage } from '../scene/raster.js'
import { uid } from './model.js'

export function drawingData(doc) {
  // Never include the source file's private undo history or reference-only photos.
  return new History({ ...withoutWorkOnlyPhotos(doc), docId: uid() }).snapshot()
}

export async function prepareDrawing(data) {
  const doc = openProject(data).get()
  const pictures = doc.layers.flatMap((l) => l.items.filter((i) => i.raster))
  await Promise.all(pendingImages(pictures))
  if (pictures.some((i) => rasterImage(i).failed)) throw Error('사진을 읽지 못했어요.')
  return { doc }
}

export function variantGroups(doc) {
  const groups = new Map()
  for (const layer of doc.layers) {
    const match = layer.name.match(/^\s*(표정|자세|눈|입|의상|머리|손|소품|배경)\s*[:：/]\s*(.+)$/)
    if (!match) continue
    const [, group, label] = match
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group).push({ id: layer.id, label: label.trim(), visible: layer.visible })
  }
  return groups
}

export function variantDoc(doc, item) {
  const visibility = new Map()
  for (const [group, options] of variantGroups(doc)) {
    const value = item.variants?.[group]
    if (!value || !options.some((o) => o.label === value)) continue
    for (const o of options) visibility.set(o.id, o.label === value)
  }
  return {
    ...doc,
    layers: doc.layers.map((l) => (visibility.has(l.id) ? { ...l, visible: visibility.get(l.id) } : l)),
  }
}

// Cache a rendered view only. The authoritative asset is a native project.
// Larger exports and per-instance layer choices always render from the source.
export function drawingView(asset, item, ctx) {
  const { doc } = asset
  const transform = ctx.getTransform()
  const ratio = Math.min(
    4096 / Math.max(doc.width, doc.height),
    Math.max(
      (item.w * Math.hypot(transform.a, transform.b)) / doc.width,
      (item.h * Math.hypot(transform.c, transform.d)) / doc.height,
      1 / Math.max(doc.width, doc.height),
    ),
  )
  const key = JSON.stringify([item.transparent, item.variants])
  if (asset.key !== key || asset.ratio < ratio * 0.999) {
    asset.canvas = render(variantDoc(doc, item), document.createElement('canvas'), {
      transparent: item.transparent !== false,
      s: ratio,
    })
    asset.ratio = ratio
    asset.key = key
  }
  return asset.canvas
}

export function fitDrawing(p, width, height, role = 'art') {
  const factor = Math.min(p.w / width, p.h / height) * (role === 'actor' ? 0.68 : 1)
  const w = width * factor,
    h = height * factor
  return { x: (p.w - w) / 2, y: role === 'actor' ? p.h * 0.94 - h : (p.h - h) / 2, w, h }
}

export async function putDrawing(s, api, doc, role = 'art', transparent = true, original = null) {
  const data = drawingData(doc)
  const prepared = await prepareDrawing(data)
  const asset = uid()
  const p = s.panel
  const item = original ?? {
    type: 'drawing',
    id: uid(),
    role,
    name: doc.name,
    ...fitDrawing(p, doc.width, doc.height, role),
  }
  if (original) {
    const h = (item.w * doc.height) / doc.width
    item.y += (item.h - h) / 2
    item.h = h
  }
  api.images.set(asset, prepared)
  s.book.assets[asset] = data
  item.asset = asset
  item.transparent = transparent
  if (!original) {
    if (role === 'background') p.items.unshift(item)
    else p.items.push(item)
  }
  api.select(item, true)
  api.commit()
}

export async function editDrawing(s, api, role, start = 'draw', item = null) {
  const p = s.panel
  const w = role === 'actor' ? 1080 : Math.max(1, Math.round(p.w))
  const h = role === 'actor' ? 1350 : Math.max(1, Math.round(p.h))
  const title =
    role === 'actor'
      ? '캐릭터'
      : role === 'background'
        ? '배경'
        : s.index + 1 + '장 ' + (s.pi + 1) + '컷'
  const doc = item
    ? structuredClone(variantDoc(api.images.get(item.asset).doc, item))
    : project({ name: title }, { width: w, height: h })
  try {
    let guide
    if (role === 'art') {
      const canvas = api.reference(item)
      if (canvas) {
        const { width, height } = canvas
        const sx = doc.width / (item?.w ?? width),
          sy = doc.height / (item?.h ?? height)
        const photo = {
          id: uid(),
          d: 'M0 0H' + width + 'V' + height + 'H0Z',
          fill: '#ffffff',
          m: [
            item?.flip ? -sx : sx,
            0,
            0,
            sy,
            item?.flip ? doc.width + item.x * sx : -(item?.x ?? 0) * sx,
            -(item?.y ?? 0) * sy,
          ],
          raster: canvas.toDataURL(),
          rasterWidth: width,
          rasterHeight: height,
          workOnly: true,
        }
        guide = { ...layer('다른 컷 요소 · 참고용', 'reference', [photo]), locked: true, opacity: 0.55 }
        doc.layers.unshift(guide)
      }
    }
    const result = await api.studio(doc, item ? 'edit' : start)
    if (!result) return
    if (guide) {
      result.layers = result.layers.filter((l) => l.id !== guide.id || l.items.some((i) => !i.workOnly))
      if (!result.layers.length) result.layers.push(layer('레이어 1'))
      delete result.layers[0].clip
    }
    if (
      !item &&
      !result.layers.some((l) => l.items.length || l.dividers?.length) &&
      result.bg === '#ffffff'
    ) {
      api.note('빈 그림은 추가하지 않았어요.')
      return
    }
    await putDrawing(s, api, result, role, item ? item.transparent : role !== 'background', item)
    if (
      !result.layers.some((l) => l.items.some((i) => !i.workOnly)) &&
      result.layers.some((l) => l.dividers?.length)
    )
      api.note('밑그림은 편집할 때만 보여요. 선을 따거나 색을 채워 보세요.')
  } catch (error) {
    console.error(error)
    api.note('그림을 적용할 수 없어요. 원본을 확인해 주세요.')
  }
}

export function drawingFields(control, item, api) {
  const { doc } = api.images.get(item.asset)
  const text = document.createElement('p')
  text.textContent = doc.width + ' × ' + doc.height + ' px · 레이어 ' + doc.layers.length + '개'
  control.append(text)
  const variants = variantGroups(doc)
  for (const [name, options] of variants) {
    const field = document.createElement('label')
    const select = document.createElement('select')
    select.add(new Option('원본 레이어 상태', ''))
    for (const option of options) select.add(new Option(option.label, option.label))
    select.value = item.variants?.[name] ?? ''
    select.onchange = () => {
      item.variants = { ...item.variants, [name]: select.value }
      api.commit()
    }
    field.append(name, select)
    control.append(field)
  }
  const details = document.createElement('details')
  details.className = 'toon-common'
  details.innerHTML =
    '<summary>레이어로 표정과 자세 바꾸기</summary><p>그림 편집에서 레이어 이름을 ‘표정:웃음’, ‘표정:놀람’처럼 지으면 이곳에서 선택할 수 있어요. 자세, 눈, 입, 의상, 머리, 손, 소품, 배경도 같은 방식으로 바꿀 수 있습니다.</p>'
  control.append(details)
}
