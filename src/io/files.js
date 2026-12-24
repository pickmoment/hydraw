import { openProject } from '../storage/project.js'
import { bitmap, render } from '../scene/index.js'
import { pendingImages, rasterImage } from '../scene/raster.js'
import { photoLayer } from './photo.js'

export function createFiles({
  state,
  drawings,
  modal,
  file,
  notify,
  tool,
  commit,
  update,
  dialog,
  displayDoc,
}) {
  function download(blob, ext, name = state.doc.name) {
    const a = document.createElement('a')
    a.download = name + '.' + ext
    a.href = URL.createObjectURL(blob)
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }

  function saveProject(backup = false) {
    try {
      const data = backup ? drawings.snapshot() : drawings.history.snapshot()
      download(
        new Blob([JSON.stringify(data)], { type: 'application/json' }),
        backup ? 'hydraw-backup' : 'hydraw',
        backup ? 'Hydraw-' + new Date().toISOString().slice(0, 10) : state.doc.name,
      )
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
    const doc = state.doc
    try {
      const images = doc.layers
        .filter((l) => l.visible && l.opacity)
        .flatMap((l) => l.items.filter((i) => i.raster))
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
  const supported = file.accept
  function load(mode) {
    file.accept =
      mode === 'backup' ? '.hydraw-backup' : mode === 'image' ? '.png,.jpg,.jpeg,.webp' : supported
    file.click()
  }
  file.onchange = async (e) => {
    const f = e.target.files[0]
    if (!f) return
    e.target.value = ''
    const doc = state.doc
    try {
      if (/\.(png|jpe?g|webp)$/i.test(f.name)) {
        const reference = await photoLayer(f, doc)
        if (doc !== state.doc) return notify('그림이 바뀌었어요. 사진을 다시 선택하세요.')
        const firstPaint = doc.layers.findIndex((l) => ['fill', 'ink'].includes(l.role))
        doc.layers.splice(firstPaint < 0 ? 0 : firstPaint, 0, reference)
        state.pin = null
        state.selected = null
        tool('transform')
        commit()
        update()
        notify('사진 밑그림을 추가했어요. 레이어에서 불투명도를 조절하세요.')
        return
      }
      const text = await f.text()
      if (f.name.toLowerCase().endsWith('.svg')) {
        const { readSVG } = await import('./svg.js')
        if (doc !== state.doc) return notify('그림이 바뀌었어요. 파일을 다시 선택하세요.')
        const l = readSVG(text, state.doc)
        state.doc.layers.push(l)
        tool('transform')
        commit()
        update()
        notify('SVG를 새 레이어로 가져왔어요.')
      } else {
        const data = JSON.parse(text)
        if (data?.library && Array.isArray(data.library.drawings)) {
          dialog(
            '그림 목록 복원',
            `<div class="stack"><p>그림 ${data.library.drawings.length + 1}개를 복사본으로 추가합니다. 기존 그림은 유지됩니다.</p><div class="row"><button class="soft" data-action="dismiss">취소</button><button class="primary grow" id="restoreLibrary">복원</button></div></div>`,
          )
          modal.querySelector('#restoreLibrary').onclick = () => {
            try {
              const restored = drawings.importBackup(data)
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
        if (file.accept === '.hydraw-backup' || f.name.endsWith('.hydraw-backup')) throw Error()
        const history = openProject(data)
        dialog(
          '프로젝트 열기',
          `<div class="stack"><p>파일을 그림 목록에 추가하고 엽니다.</p><div class="row"><button class="soft" data-action="dismiss">취소</button><button class="primary grow" id="go">열기</button></div></div>`,
        )
        modal.querySelector('#go').onclick = () => {
          modal.close()
          displayDoc(drawings.import(history))
        }
      }
    } catch {
      if (modal.open) modal.close()
      notify('파일을 열 수 없어요. 그림이나 백업 파일을 확인해 주세요.')
    }
  }
  return { saveProject, saveSVG, savePNG, load, backup: () => saveProject(true) }
}
