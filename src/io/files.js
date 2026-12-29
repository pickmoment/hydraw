import { projectVersion } from '../storage/history.js'
import { openProject } from '../storage/project.js'
import { bitmap, project, render } from '../scene/index.js'
import { pendingImages, rasterImage } from '../scene/raster.js'
import { photoLayer } from './photo.js'
import { visiblePaintLayers } from '../scene/hierarchy.js'
import { withoutWorkOnlyPhotos } from '../scene/photo-mode.js'

const formats = {
  project: '.hydraw',
  backup: '.hydraw-backup',
  svg: '.svg',
  image: '.png,.jpg,.jpeg,.webp',
  vectorize: '.png,.jpg,.jpeg,.webp,.bmp',
}
const errors = {
  project: '프로젝트를 열 수 없어요. Hydraw 파일(.hydraw)을 선택하세요.',
  backup: '백업을 열 수 없어요. 그림 목록 백업(.hydraw-backup)을 선택하세요.',
  svg: 'SVG를 가져올 수 없어요. 벡터 도형이 있는 SVG 파일을 선택하세요.',
  image: '사진을 읽을 수 없어요. PNG, JPG 또는 WebP 파일을 선택하세요.',
  vectorize: '이미지를 변환할 수 없어요. PNG, JPG, WebP 또는 BMP 파일을 선택하세요.',
}

export function createFiles({
  state,
  getDrawings,
  modal,
  file,
  notify,
  tool,
  commit,
  update,
  dialog,
  displayDoc,
  editLooks,
  ensureSketchVisible,
}) {
  function download(blob, ext, name = state.doc.name) {
    const a = document.createElement('a')
    a.download = name + '.' + ext
    a.href = URL.createObjectURL(blob)
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }

  function saveProject(backup = false) {
    const drawings = getDrawings()
    try {
      const data = backup ? drawings.snapshot() : drawings.history.snapshot()
      download(
        new Blob([JSON.stringify(data)], { type: 'application/json' }),
        backup ? 'hydraw-backup' : 'hydraw',
        backup ? 'Hydraw-' + new Date().toISOString().slice(0, 10) : state.doc.name,
      )
      const includesPhotos = (backup ? data.drawings : [data]).some(({ records }) =>
        records.some(({ items }) => items.some(([, item]) => item.raster && !item.wash)),
      )
      if (includesPhotos) {
        notify(
          (backup ? '목록 백업' : 'Hydraw 파일') +
            '을 공유하면 편집 기록에 포함된 사진도 함께 전달돼요.',
          true,
        )
      }
    } catch {
      alert(
        backup
          ? '목록 백업을 만들지 못했어요. 각 그림을 따로 저장해 주세요.'
          : '프로젝트 파일을 만들지 못했어요.',
      )
    }
  }
  async function saveSVG() {
    const { exportSVG } = await import('./svg.js')
    download(new Blob([exportSVG(state.doc)], { type: 'image/svg+xml' }), 'svg')
  }
  async function savePNG(s, transparent) {
    const doc = withoutWorkOnlyPhotos(state.doc)
    try {
      const images = visiblePaintLayers(doc.layers).flatMap((l) => l.items.filter((i) => i.raster))
      await Promise.all(pendingImages(images))
      if (images.some((i) => rasterImage(i).failed))
        return notify('사진을 읽을 수 없어 이미지를 저장하지 못했어요.')
      render(doc, bitmap(s, doc), { s, transparent }).toBlob((blob) =>
        blob ? download(blob, 'png', doc.name) : notify('이미지를 만들지 못했어요.'),
      )
    } catch {
      notify('더 낮은 해상도로 시도해 주세요.')
    }
  }
  function importLayers(layers, name, newSize, source) {
    if (layers.some((l) => l.dividers?.length)) ensureSketchVisible()
    if (newSize && state.animation) return notify('애니메이션에서는 현재 그림에 추가해 주세요.')
    if (newSize) {
      const drawing = project({ name }, newSize)
      drawing.layers = layers
      displayDoc(getDrawings().create(drawing))
      notify(source + '로 새 그림을 만들었어요.')
      return
    }
    const previous = state.pin
    state.doc.layers.push(...layers)
    state.pin = layers.at(-1).id
    state.selected = null
    tool('transform')
    commit(previous)
    update()
    notify('현재 그림에 ' + source + '를 새 레이어로 가져왔어요.')
  }
  let request
  function load(mode = 'project', newSize, workOnly = false) {
    const sketch = mode === 'sketch'
    if (sketch) mode = 'vectorize'
    request = { mode, newSize, workOnly, sketch, doc: state.doc }
    file.accept = formats[mode]
    file.click()
  }
  file.oncancel = () => {
    request = undefined
  }
  file.onchange = async (e) => {
    const intent = request
    request = undefined
    const f = e.target.files[0]
    if (!f) return
    e.target.value = ''
    const doc = intent?.doc ?? state.doc
    const ext = f.name.slice(f.name.lastIndexOf('.')).toLowerCase()
    const mode =
      intent?.mode ?? Object.keys(formats).find((key) => formats[key].split(',').includes(ext))
    const name = f.name.slice(0, -ext.length).trim().slice(0, 60)
    try {
      // A native file picker can let the user override the accept filter.
      if (!formats[mode]?.split(',').includes(ext)) throw Error()
      if (mode === 'vectorize') {
        const { readBitmap, previewShapes } = await import('./image-shapes.js')
        const image = await readBitmap(f)
        if (doc !== state.doc || modal.open) return notify('이미지를 다시 선택하세요.')
        previewShapes(
          image,
          modal,
          dialog,
          doc,
          (layers, newSize, style) => {
            if (doc !== state.doc) return notify('그림이 바뀌었어요. 이미지를 다시 선택하세요.')
            importLayers(layers, name, newSize, '이미지')
            if (style) editLooks(newSize ? undefined : layers.at(-1).id)
          },
          intent?.sketch,
        )
        return
      }
      if (mode === 'image') {
        const reference = await photoLayer(f, doc, intent?.workOnly)
        if (doc !== state.doc) return notify('그림이 바뀌었어요. 사진을 다시 선택하세요.')
        doc.layers.unshift(reference)
        state.selected = null
        tool('transform')
        commit()
        update()
        notify(
          intent?.workOnly
            ? '작업용 사진을 추가했어요. 레이어에서 설정을 바꿀 수 있어요.'
            : '사진 밑그림을 추가했어요. 레이어에서 불투명도를 조절하세요.',
        )
        return
      }
      const text = await f.text()
      if (mode === 'svg') {
        const { readSVG } = await import('./svg.js')
        if (doc !== state.doc) return notify('그림이 바뀌었어요. 파일을 다시 선택하세요.')
        importLayers([readSVG(text, intent?.newSize ?? doc)], name, intent?.newSize, 'SVG')
      } else {
        const data = JSON.parse(text)
        if (data?.version !== projectVersion) {
          if (modal.open) modal.close()
          return notify('이 버전에서는 v' + projectVersion + ' 프로젝트와 목록 백업만 열 수 있어요.')
        }
        if (mode === 'backup') {
          if (!Array.isArray(data.drawings) || !data.drawings.length) throw Error()
          dialog(
            '그림 목록 복원',
            `<div class="stack"><p>그림 ${data.drawings.length}개를 복사본으로 추가합니다. 기존 그림은 유지됩니다.</p><div class="row"><button class="soft" data-action="dismiss">취소</button><button class="primary grow" id="restoreLibrary">복원</button></div></div>`,
          )
          modal.querySelector('#restoreLibrary').onclick = () => {
            try {
              const restored = getDrawings().importBackup(data)
              modal.close()
              displayDoc(restored)
              notify('그림 목록에 복사본을 추가했어요.')
            } catch {
              modal.querySelector('p').textContent =
                '백업을 읽을 수 없어요. 그림 목록 파일을 확인해 주세요.'
            }
          }
          return
        }
        const history = openProject(data)
        dialog(
          '프로젝트 열기',
          `<div class="stack"><p>파일을 그림 목록에 추가하고 엽니다.</p><div class="row"><button class="soft" data-action="dismiss">취소</button><button class="primary grow" id="go">열기</button></div></div>`,
        )
        modal.querySelector('#go').onclick = () => {
          modal.close()
          displayDoc(getDrawings().import(history))
        }
      }
    } catch {
      if (modal.open) modal.close()
      notify(errors[mode] ?? '지원하지 않는 파일 형식이에요.')
    }
  }
  return { saveProject, saveSVG, savePNG, load, backup: () => saveProject(true) }
}
